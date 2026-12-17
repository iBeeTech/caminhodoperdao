/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeEach } from "vitest";

import {
  checkInByToken,
  checkInRegistration,
  ensureCheckinToken,
  newCheckinToken,
  offlineCheckinTime,
  parseCheckinToken,
  undoCheckIn,
} from "../../functions/_utils/checkin";
import {
  onRequestGet as checkinGet,
  onRequestPost as checkinPost,
} from "../../functions/api/admin/checkin";
import { onRequestPost as checkinCpfPost } from "../../functions/api/admin/checkin-cpf";
import { createJwt } from "../../functions/_utils/adminAuth";

const JWT_SECRET = "segredo-de-teste";
const ADMIN_A = "maria@exemplo.com";
const ADMIN_B = "joao@exemplo.com";
/** Hora fixa: o mock não chama datetime('now') de verdade. */
const NOW = "2026-08-02 10:42:07";

interface RegRow {
  id: string;
  name: string;
  status: "PENDING" | "PAID" | "CANCELED";
  checked_in_at: string | null;
  checked_in_by: string | null;
  checkin_token?: string | null;
  event_year?: number;
  walk?: string;
  is_staff?: number;
  sleep_at_monastery?: number;
  allergy_medication_details?: string | null;
  dietary_restriction_details?: string | null;
}

const TOKEN_PAGA = "0123456789abcdef0123456789abcdef";
const TOKEN_PENDENTE = "fedcba9876543210fedcba9876543210";
const TOKEN_AGOSTO = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

// Mock mínimo do D1: só as três queries do fluxo de credenciamento. O que
// importa aqui é reproduzir o UPDATE condicional e o meta.changes, que é o
// mecanismo que impede a baixa dupla.
class CheckinD1 {
  registrations: RegRow[] = [];

  prepare(query: string) {
    const db = this;
    const statement = {
      _args: [] as any[],
      bind(...args: any[]) {
        this._args = args;
        return this;
      },
      async first<T = any>(): Promise<T | null> {
        return db.runFirst(query, this._args) as T | null;
      },
      async run() {
        return db.runExec(query, this._args);
      },
    };
    return statement as any;
  }

  private runFirst(query: string, args: any[]): any {
    if (query.includes("WHERE checkin_token = ?1")) {
      return this.registrations.find((r) => r.checkin_token === args[0]) ?? null;
    }
    if (/FROM registrations\s+WHERE id = \?/.test(query)) {
      return this.registrations.find((r) => r.id === args[0]) ?? null;
    }
    return null;
  }

  private runExec(query: string, args: any[]) {
    if (query.includes("SET checkin_token = ?1 WHERE id = ?2 AND checkin_token IS NULL")) {
      const [token, id] = args;
      const row = this.registrations.find((r) => r.id === id && !r.checkin_token);
      if (!row) return { success: true, meta: { changes: 0 } };
      row.checkin_token = token;
      return { success: true, meta: { changes: 1 } };
    }
    if (query.includes("SET checked_in_at = COALESCE(?3, datetime('now'))")) {
      const [by, id, at] = args;
      const row = this.registrations.find(
        (r) => r.id === id && r.status === "PAID" && r.checked_in_at === null
      );
      if (!row) return { success: true, meta: { changes: 0 } };
      row.checked_in_at = at ?? NOW;
      row.checked_in_by = by;
      return { success: true, meta: { changes: 1 } };
    }
    if (query.includes("SET checked_in_at = NULL")) {
      const [id] = args;
      const row = this.registrations.find((r) => r.id === id && r.checked_in_at !== null);
      if (!row) return { success: true, meta: { changes: 0 } };
      row.checked_in_at = null;
      row.checked_in_by = null;
      return { success: true, meta: { changes: 1 } };
    }
    return { success: true, meta: { changes: 0 } };
  }
}

function makeDb(): CheckinD1 {
  const db = new CheckinD1();
  db.registrations = [
    {
      id: "reg-paga",
      name: "Maria de Souza",
      status: "PAID",
      checked_in_at: null,
      checked_in_by: null,
      checkin_token: TOKEN_PAGA,
      event_year: 2027,
      walk: "quaresma",
      is_staff: 0,
      sleep_at_monastery: 0,
      allergy_medication_details: "Dipirona",
      dietary_restriction_details: null,
    },
    {
      id: "reg-pendente",
      name: "Ana Lima",
      status: "PENDING",
      checked_in_at: null,
      checked_in_by: null,
      checkin_token: TOKEN_PENDENTE,
      event_year: 2027,
      walk: "quaresma",
    },
    {
      id: "reg-agosto",
      name: "José Prado",
      status: "PAID",
      checked_in_at: null,
      checked_in_by: null,
      checkin_token: TOKEN_AGOSTO,
      event_year: 2026,
      walk: "agosto",
    },
    {
      id: "reg-sem-token",
      name: "Rita Alves",
      status: "PAID",
      checked_in_at: null,
      checked_in_by: null,
      checkin_token: null,
      event_year: 2027,
      walk: "quaresma",
    },
  ];
  return db;
}

function makeEnv(db: CheckinD1) {
  return {
    DB: db as unknown as D1Database,
    ADMIN_JWT_SECRET: JWT_SECRET,
    EVENT_YEAR: "2027",
    EVENT_WALK: "quaresma",
  };
}

async function makeToken(sub: string): Promise<string> {
  return createJwt({ sub, role: "admin" }, JWT_SECRET, 3600);
}

function postContext(env: ReturnType<typeof makeEnv>, token: string | null, body: unknown) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return {
    request: new Request("https://exemplo.test/api/admin/checkin", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    env,
  } as any;
}

describe("credenciamento (util)", () => {
  let db: CheckinD1;

  beforeEach(() => {
    db = makeDb();
  });

  it("dá a baixa de um inscrito pago e registra quem credenciou", async () => {
    const result = await checkInRegistration(db as unknown as D1Database, "reg-paga", ADMIN_A);

    expect(result.ok).toBe(true);
    expect(db.registrations[0].checked_in_at).toBe(NOW);
    expect(db.registrations[0].checked_in_by).toBe(ADMIN_A);
  });

  it("segunda baixa no mesmo nome não sobrescreve e devolve quem credenciou antes", async () => {
    await checkInRegistration(db as unknown as D1Database, "reg-paga", ADMIN_A);
    const second = await checkInRegistration(db as unknown as D1Database, "reg-paga", ADMIN_B);

    expect(second.ok).toBe(false);
    if (second.ok) throw new Error("esperava conflito");
    expect(second.reason).toBe("already_checked_in");
    expect(second.row?.checked_in_by).toBe(ADMIN_A);
    // O registro continua com a autoria do primeiro voluntário.
    expect(db.registrations[0].checked_in_by).toBe(ADMIN_A);
  });

  it("não credencia quem não está pago", async () => {
    const result = await checkInRegistration(db as unknown as D1Database, "reg-pendente", ADMIN_A);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("esperava falha");
    expect(result.reason).toBe("not_paid");
    expect(db.registrations[1].checked_in_at).toBeNull();
  });

  it("id inexistente devolve not_found", async () => {
    const result = await checkInRegistration(db as unknown as D1Database, "nao-existe", ADMIN_A);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("esperava falha");
    expect(result.reason).toBe("not_found");
    expect(result.row).toBeNull();
  });

  it("desfazer limpa a baixa e permite credenciar de novo", async () => {
    await checkInRegistration(db as unknown as D1Database, "reg-paga", ADMIN_A);

    const undone = await undoCheckIn(db as unknown as D1Database, "reg-paga");
    expect(undone.ok).toBe(true);
    expect(db.registrations[0].checked_in_at).toBeNull();
    expect(db.registrations[0].checked_in_by).toBeNull();

    const again = await checkInRegistration(db as unknown as D1Database, "reg-paga", ADMIN_B);
    expect(again.ok).toBe(true);
    expect(db.registrations[0].checked_in_by).toBe(ADMIN_B);
  });

  it("desfazer em quem não foi credenciado não muda nada", async () => {
    const result = await undoCheckIn(db as unknown as D1Database, "reg-paga");

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("esperava falha");
    expect(result.reason).toBe("not_checked_in");
  });
});

describe("POST /api/admin/checkin", () => {
  let db: CheckinD1;

  beforeEach(() => {
    db = makeDb();
  });

  it("sem token responde 401 e não credencia ninguém", async () => {
    const res = await checkinPost(postContext(makeEnv(db), null, { id: "reg-paga", checkIn: true }));

    expect(res.status).toBe(401);
    expect(db.registrations[0].checked_in_at).toBeNull();
  });

  it("com token válido credencia e responde com o horário e o autor", async () => {
    const token = await makeToken(ADMIN_A);
    const res = await checkinPost(
      postContext(makeEnv(db), token, { id: "reg-paga", checkIn: true })
    );
    const body = (await res.json()) as any;

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.checked_in_at).toBe(NOW);
    // A autoria vem do JWT, não do corpo da requisição.
    expect(body.checked_in_by).toBe(ADMIN_A);
  });

  it("conflito responde 409 dizendo quem já tinha credenciado", async () => {
    const tokenA = await makeToken(ADMIN_A);
    const tokenB = await makeToken(ADMIN_B);
    await checkinPost(postContext(makeEnv(db), tokenA, { id: "reg-paga", checkIn: true }));

    const res = await checkinPost(
      postContext(makeEnv(db), tokenB, { id: "reg-paga", checkIn: true })
    );
    const body = (await res.json()) as any;

    expect(res.status).toBe(409);
    expect(body.error).toBe("already_checked_in");
    expect(body.checked_in_by).toBe(ADMIN_A);
    expect(body.checked_in_at).toBe(NOW);
  });

  it("id inexistente responde 404", async () => {
    const token = await makeToken(ADMIN_A);
    const res = await checkinPost(postContext(makeEnv(db), token, { id: "sumiu", checkIn: true }));

    expect(res.status).toBe(404);
  });

  it("corpo inválido responde 400", async () => {
    const token = await makeToken(ADMIN_A);
    const res = await checkinPost(postContext(makeEnv(db), token, { id: "reg-paga" }));

    expect(res.status).toBe(400);
    expect(db.registrations[0].checked_in_at).toBeNull();
  });
});

const QUARESMA_2027 = { year: 2027, walk: "quaresma" as const };

describe("QR code do credenciamento (util)", () => {
  let db: CheckinD1;

  beforeEach(() => {
    db = makeDb();
  });

  it("gera tokens de 32 hex, diferentes a cada chamada", () => {
    const a = newCheckinToken();
    const b = newCheckinToken();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });

  it("lê o token puro ou a URL do QR, e recusa qualquer outra coisa", () => {
    expect(parseCheckinToken(TOKEN_PAGA)).toBe(TOKEN_PAGA);
    expect(parseCheckinToken(TOKEN_PAGA.toUpperCase())).toBe(TOKEN_PAGA);
    expect(
      parseCheckinToken(`https://caminhodoperdao.com.br/admin/credenciamento/qr?t=${TOKEN_PAGA}`)
    ).toBe(TOKEN_PAGA);
    // Um PIX copia-e-cola, um link qualquer, CPF: nada disso é QR de credenciamento.
    expect(parseCheckinToken("00020126580014br.gov.bcb.pix0136")).toBeNull();
    expect(parseCheckinToken("https://exemplo.com/?t=123")).toBeNull();
    expect(parseCheckinToken("123.456.789-09")).toBeNull();
    expect(parseCheckinToken(undefined)).toBeNull();
  });

  it("dá token a quem não tem e não troca o de quem já tem", async () => {
    const novo = await ensureCheckinToken(db as unknown as D1Database, "reg-sem-token");
    expect(novo).toMatch(/^[0-9a-f]{32}$/);
    expect(await ensureCheckinToken(db as unknown as D1Database, "reg-sem-token")).toBe(novo);
    expect(await ensureCheckinToken(db as unknown as D1Database, "reg-paga")).toBe(TOKEN_PAGA);
  });

  it("baixa pelo QR devolve os alertas que a equipe precisa ver", async () => {
    const result = await checkInByToken(
      db as unknown as D1Database,
      TOKEN_PAGA,
      ADMIN_A,
      QUARESMA_2027
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("esperava sucesso");
    expect(result.card.name).toBe("Maria de Souza");
    expect(result.card.allergy_medication_details).toBe("Dipirona");
    expect(result.card.checked_in_by).toBe(ADMIN_A);
  });

  it("QR de outra caminhada não credencia", async () => {
    const result = await checkInByToken(
      db as unknown as D1Database,
      TOKEN_AGOSTO,
      ADMIN_A,
      QUARESMA_2027
    );
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("esperava falha");
    expect(result.reason).toBe("other_edition");
    expect(db.registrations[2].checked_in_at).toBeNull();
  });

  it("QR lido duas vezes: a segunda diz quem já credenciou", async () => {
    await checkInByToken(db as unknown as D1Database, TOKEN_PAGA, ADMIN_A, QUARESMA_2027);
    const second = await checkInByToken(
      db as unknown as D1Database,
      TOKEN_PAGA,
      ADMIN_B,
      QUARESMA_2027
    );
    expect(second.ok).toBe(false);
    if (second.ok) throw new Error("esperava conflito");
    expect(second.reason).toBe("already_checked_in");
    expect(second.card?.checked_in_by).toBe(ADMIN_A);
  });

  it("hora da leitura offline: aceita até 24h atrás, recusa futuro e lixo", () => {
    const now = Date.parse("2027-03-07T02:30:00Z");
    expect(offlineCheckinTime(Date.parse("2027-03-07T02:04:10Z"), now)).toBe("2027-03-07 02:04:10");
    expect(offlineCheckinTime(now + 60 * 60 * 1000, now)).toBeNull();
    expect(offlineCheckinTime(now - 2 * 24 * 60 * 60 * 1000, now)).toBeNull();
    expect(offlineCheckinTime("ontem", now)).toBeNull();
  });
});

describe("POST /api/admin/checkin com QR", () => {
  let db: CheckinD1;

  beforeEach(() => {
    db = makeDb();
  });

  it("credencia pela URL do QR e devolve o cartão da pessoa", async () => {
    const token = await makeToken(ADMIN_A);
    const res = await checkinPost(
      postContext(makeEnv(db), token, {
        token: `https://caminhodoperdao.com.br/admin/credenciamento/qr?t=${TOKEN_PAGA}`,
      })
    );
    const body = (await res.json()) as any;

    expect(res.status).toBe(200);
    expect(body.registration.name).toBe("Maria de Souza");
    expect(body.registration.checked_in_by).toBe(ADMIN_A);
  });

  it("leitura feita sem sinal grava a hora em que o QR foi lido", async () => {
    const token = await makeToken(ADMIN_A);
    const lidoEm = Date.now() - 10 * 60 * 1000;
    await checkinPost(postContext(makeEnv(db), token, { token: TOKEN_PAGA, at: lidoEm }));

    expect(db.registrations[0].checked_in_at).toBe(
      new Date(lidoEm).toISOString().slice(0, 19).replace("T", " ")
    );
  });

  it("pendente responde 409 not_paid; QR de agosto, 409 other_edition", async () => {
    const token = await makeToken(ADMIN_A);
    const pend = await checkinPost(postContext(makeEnv(db), token, { token: TOKEN_PENDENTE }));
    expect(pend.status).toBe(409);
    expect(((await pend.json()) as any).error).toBe("not_paid");

    const ago = await checkinPost(postContext(makeEnv(db), token, { token: TOKEN_AGOSTO }));
    expect(ago.status).toBe(409);
    expect(((await ago.json()) as any).error).toBe("other_edition");
  });

  it("QR desconhecido responde 404 e lixo responde 400", async () => {
    const token = await makeToken(ADMIN_A);
    const unknown = await checkinPost(
      postContext(makeEnv(db), token, { token: "0".repeat(32) })
    );
    expect(unknown.status).toBe(404);

    const lixo = await checkinPost(postContext(makeEnv(db), token, { token: "PIX-123" }));
    expect(lixo.status).toBe(400);
  });

  it("botão da lista não credencia inscrição de outra caminhada", async () => {
    const token = await makeToken(ADMIN_A);
    const res = await checkinPost(postContext(makeEnv(db), token, { id: "reg-agosto", checkIn: true }));

    expect(res.status).toBe(409);
    expect(((await res.json()) as any).error).toBe("other_edition");
    expect(db.registrations[2].checked_in_at).toBeNull();
  });

  it("GET ?t= mostra a pessoa sem dar baixa", async () => {
    const token = await makeToken(ADMIN_A);
    const res = await checkinGet({
      request: new Request(`https://exemplo.test/api/admin/checkin?t=${TOKEN_PAGA}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env: makeEnv(db),
    } as any);
    const body = (await res.json()) as any;

    expect(res.status).toBe(200);
    expect(body.registration.name).toBe("Maria de Souza");
    expect(body.sameEdition).toBe(true);
    expect(db.registrations[0].checked_in_at).toBeNull();
  });
});

describe("POST /api/admin/checkin-cpf", () => {
  it("CPF inválido responde 400 e sem chave de CPF responde 503, sem tocar em ninguém", async () => {
    const db = makeDb();
    const token = await makeToken(ADMIN_A);
    const call = (cpf: string) =>
      checkinCpfPost(postContext(makeEnv(db), token, { cpf }));

    expect((await call("123")).status).toBe(400);
    // makeEnv não tem CPF_ENCRYPTION_KEY/IV: a busca fica indisponível.
    expect((await call("529.982.247-25")).status).toBe(503);
    expect(db.registrations.every((r) => r.checked_in_at === null)).toBe(true);
  });
});
