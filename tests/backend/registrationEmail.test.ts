/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { inflateSync } from "node:zlib";
import jsQR from "jsqr";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { d1, openSqlite } from "./helpers/sqliteD1";
import { qrPng } from "../../functions/_utils/qrPng";
import {
  ConfirmationData,
  checkinQrText,
  enviarEmailDeInscricaoConfirmada,
  enviarEmailDeInscricaoConfirmadaEmSegundoPlano,
  reenviarEmailsQueFalharam,
  linhasDoCredenciamento,
  montarEmailDeConfirmacao,
  nomeDaCaminhada,
} from "../../functions/_utils/registrationEmail";

/**
 * E-mail "inscrição confirmada" com o QR do credenciamento.
 *
 * O que mais importa aqui: o QR que vai no e-mail tem de ser LIDO pelo leitor
 * do credenciamento (por isso o teste decodifica o PNG de volta), e o e-mail da
 * inscrição de dependente vai para o titular, com o QR da pessoa inscrita.
 */

// ---------- PNG ----------

/** Lê o PNG em tons de cinza que qrPng gera e devolve RGBA para o jsQR. */
function decodePng(png: Uint8Array): { width: number; height: number; rgba: Uint8ClampedArray } {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Uint8Array[] = [];
  while (offset < png.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      expect(data[8]).toBe(8);
      expect(data[9]).toBe(0);
    }
    if (type === "IDAT") idat.push(data);
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    expect(raw[y * (width + 1)]).toBe(0); // filtro "nenhum"
    for (let x = 0; x < width; x += 1) {
      const v = raw[y * (width + 1) + 1 + x];
      rgba.set([v, v, v, 255], (y * width + x) * 4);
    }
  }
  return { width, height, rgba };
}

describe("qrPng", () => {
  it("gera um PNG que o leitor decodifica de volta na URL do credenciamento", async () => {
    const text = checkinQrText("https://caminhodoperdao.com.br", "0123456789abcdef0123456789abcdef");
    const png = await qrPng(text);

    expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const { width, height, rgba } = decodePng(png);
    expect(width).toBe(height);
    expect(jsQR(rgba, width, height)?.data).toBe(text);
  });

  it("fica pequeno o bastante para ir dentro do e-mail", async () => {
    const png = await qrPng(checkinQrText("https://caminhodoperdao.com.br", "f".repeat(32)));
    expect(png.length).toBeLessThan(20_000);
  });
});

// ---------- texto ----------

const BASE: ConfirmationData = {
  personName: "João da Silva",
  ownerName: null,
  registrationNumber: "007-2027-Q",
  walkName: "Caminhada Quaresmal 2027 (1ª edição)",
  eventDate: "2027-03-06",
  arrivalDate: null,
  checkinLines: ["23h - Início do credenciamento"],
  siteUrl: "https://caminhodoperdao.com.br",
};

describe("montarEmailDeConfirmacao", () => {
  it("traz nome, número, caminhada com data, credenciamento e o QR embutido", () => {
    const email = montarEmailDeConfirmacao(BASE);
    expect(email.subject).toBe("Inscrição confirmada — nº 007-2027-Q");
    for (const corpo of [email.bodyHtml, email.bodyText]) {
      expect(corpo).toContain("Olá, João da Silva!");
      expect(corpo).toContain("007-2027-Q");
      expect(corpo).toContain("Caminhada: Caminhada Quaresmal 2027 (1ª edição), 6 de março de 2027");
      expect(corpo).toContain("23h - Início do credenciamento");
      expect(corpo).toContain("Ver meu QR Code");
      expect(corpo).toContain("https://caminhodoperdao.com.br/meu-qr");
    }
    expect(email.bodyHtml).toContain('src="cid:qr-credenciamento"');
  });

  it("inscrição de dependente: fala com o titular e nomeia a pessoa inscrita", () => {
    const email = montarEmailDeConfirmacao({ ...BASE, personName: "Dona Rosa", ownerName: "Maria Titular" });
    expect(email.subject).toBe("Inscrição de Dona Rosa confirmada — nº 007-2027-Q");
    expect(email.bodyText).toContain("Olá, Maria Titular!");
    expect(email.bodyText).toContain("a inscrição de Dona Rosa, que você fez pela sua conta, está confirmada");
    expect(email.bodyText).toContain("O QR de Dona Rosa também fica no site");
    expect(email.bodyText).not.toContain("Olá, Dona Rosa");
  });

  it("titular sem nome na conta: cumprimenta sem nome, nunca com o nome do dependente", () => {
    const email = montarEmailDeConfirmacao({ ...BASE, personName: "Dona Rosa", ownerName: "" });
    expect(email.bodyText.startsWith("Olá!")).toBe(true);
    expect(email.bodyText).not.toContain("Olá, Dona Rosa");
  });

  it("sem data no admin e sem horário de credenciamento, o e-mail sai sem esses trechos", () => {
    const email = montarEmailDeConfirmacao({ ...BASE, eventDate: null, checkinLines: [] });
    expect(email.bodyText).toContain("- Caminhada: Caminhada Quaresmal 2027 (1ª edição)\n");
    expect(email.bodyText).not.toContain("credenciamento\n- ");
  });

  it("pernoite mostra a data de chegada", () => {
    const email = montarEmailDeConfirmacao({ ...BASE, arrivalDate: "2027-07-31" });
    expect(email.bodyText).toContain("Pernoite no mosteiro: chegada em 31 de julho de 2027.");
  });

  it("vaga recebida por transferência não fala em PIX", () => {
    const email = montarEmailDeConfirmacao({ ...BASE, motivo: "transferencia" });
    expect(email.bodyText).toContain("A vaga que transferiram para você está confirmada");
    expect(email.bodyText).not.toContain("PIX");
  });

  it("data fora do formato AAAA-MM-DD fica fora do e-mail (nada de Invalid Date)", () => {
    const email = montarEmailDeConfirmacao({ ...BASE, eventDate: "06/03/2027", arrivalDate: "x" });
    expect(email.bodyText).not.toContain("Invalid Date");
    expect(email.bodyText).not.toContain("Pernoite");
  });

  it("escapa o nome digitado no HTML", () => {
    const email = montarEmailDeConfirmacao({ ...BASE, personName: '<img src=x onerror="y">' });
    expect(email.bodyHtml).not.toContain("<img src=x");
    expect(email.bodyHtml).toContain("&lt;img src=x");
  });

  it("monta o nome da caminhada a partir do ordinal que o admin guarda", () => {
    expect(nomeDaCaminhada("quaresma", 2027, "1ª")).toBe("Caminhada Quaresmal 2027 (1ª edição)");
    expect(nomeDaCaminhada("agosto", 2027, "20ª")).toBe("Caminho do Perdão 2027 (20ª edição)");
    expect(nomeDaCaminhada("advento", 2027, null)).toBe("Caminhada do Advento 2027");
  });

  it("acha as linhas do cronograma que falam do credenciamento", () => {
    expect(
      linhasDoCredenciamento("17h - Chegada\n19h - Jantar", "2h - Despertar\n3h - Início do Credenciamento\n4h - Saída")
    ).toEqual(["3h - Início do Credenciamento"]);
  });
});

// ---------- envio ----------

const SCHEMA = `
CREATE TABLE registrations (
  id TEXT PRIMARY KEY, email TEXT, name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL,
  registration_number TEXT, event_year INTEGER, walk TEXT, sleep_at_monastery INTEGER NOT NULL DEFAULT 0,
  dependent_id TEXT, registered_by_user_id TEXT, checkin_token TEXT,
  user_id TEXT, is_staff INTEGER NOT NULL DEFAULT 0, payment_provider TEXT
);
CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, name TEXT);
CREATE TABLE walk_settings (
  event_year INTEGER, walk TEXT, edition_label TEXT, details TEXT, event_date TEXT, arrival_date TEXT,
  schedule_arrival TEXT, schedule_walk TEXT
);
`;

let sqlite: any;
let env: any;
let fetchMock: ReturnType<typeof vi.fn>;
const realFetch = globalThis.fetch;

beforeEach(() => {
  sqlite = openSqlite();
  sqlite.exec(SCHEMA);
  sqlite.exec(`
    INSERT INTO users VALUES ('u1', 'maria@exemplo.com', 'Maria Titular');
    INSERT INTO walk_settings VALUES (2027, 'quaresma', '1ª',
      'Credenciamento no Mosteiro de Claraval às 23h.' || char(10) || 'Saída à meia-noite.',
      '2027-03-06', NULL, NULL, NULL);
    INSERT INTO registrations VALUES ('r1', 'joao@exemplo.com', 'João', 'PAID', '001-2027-Q', 2027, 'quaresma', 0, NULL, NULL, NULL, 'u9', 0, 'woovi');
    INSERT INTO registrations VALUES ('r2', 'maria@exemplo.com', 'Dona Rosa', 'PAID', '002-2027-Q', 2027, 'quaresma', 0, 'd1', 'u1', NULL, NULL, 0, 'woovi');
    INSERT INTO registrations VALUES ('r3', 'ana@exemplo.com', 'Ana', 'PENDING', NULL, 2027, 'quaresma', 0, NULL, NULL, NULL, 'u8', 0, 'woovi');
    INSERT INTO registrations VALUES ('r4', 'equipe@exemplo.com', 'Zé da Equipe', 'PAID', 'S-001-2027-Q', 2027, 'quaresma', 0, NULL, NULL, NULL, NULL, 1, 'cortesia');
    INSERT INTO registrations VALUES ('r5', '', 'Sem E-mail', 'PAID', 'C-001-2027-Q', 2027, 'quaresma', 0, NULL, NULL, NULL, NULL, 0, 'cortesia');
  `);
  // A migration de verdade, por cima do esquema mínimo.
  sqlite.exec(readFileSync(join(__dirname, "../../migrations/047_confirmation_email.sql"), "utf8"));
  env = { DB: d1(sqlite), RESEND_API_KEY: "re_teste", SITE_URL: "https://caminhodoperdao.com.br" };
  fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

function sentBody(): any {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(url).toBe("https://api.resend.com/emails");
  return JSON.parse(String(init.body));
}

describe("enviarEmailDeInscricaoConfirmada", () => {
  it("manda para o e-mail da inscrição, com o QR da pessoa como imagem embutida", async () => {
    expect(await enviarEmailDeInscricaoConfirmada(env, "r1")).toBe("enviado");

    const body = sentBody();
    expect(body.to).toEqual(["joao@exemplo.com"]);
    expect(body.subject).toBe("Inscrição confirmada — nº 001-2027-Q");
    expect(body.html).toContain('src="cid:qr-credenciamento"');
    // Como a migration 045 grava a Quaresma: só o ordinal, e o horário em "details".
    expect(body.text).toContain("Caminhada: Caminhada Quaresmal 2027 (1ª edição), 6 de março de 2027");
    expect(body.text).toContain("- Credenciamento no Mosteiro de Claraval às 23h.");
    expect(body.text).not.toContain("Saída à meia-noite");
    expect(body.attachments).toHaveLength(1);
    expect(body.attachments[0].content_id).toBe("qr-credenciamento");
    expect(body.attachments[0].filename).toBe("qr-inscricao-001-2027-Q.png");

    // O QR do e-mail é o mesmo token que a tela mostra (gerado aqui, se faltava).
    const token = sqlite.prepare("SELECT checkin_token FROM registrations WHERE id = 'r1'").get().checkin_token;
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    const png = new Uint8Array(Buffer.from(body.attachments[0].content, "base64"));
    const { width, height, rgba } = decodePng(png);
    expect(jsQR(rgba, width, height)?.data).toBe(
      `https://caminhodoperdao.com.br/admin/credenciamento/qr?t=${token}`
    );
  });

  it("dependente: vai para o e-mail do titular, falando com ele, com o QR do dependente", async () => {
    expect(await enviarEmailDeInscricaoConfirmada(env, "r2")).toBe("enviado");
    const body = sentBody();
    expect(body.to).toEqual(["maria@exemplo.com"]);
    expect(body.subject).toContain("Inscrição de Dona Rosa confirmada");
    expect(body.text).toContain("Olá, Maria Titular!");
  });

  it("não manda nada para inscrição que não está paga", async () => {
    expect(await enviarEmailDeInscricaoConfirmada(env, "r3")).toBe("nao_confirmada");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falha do Resend não lança: só devolve false", async () => {
    fetchMock.mockResolvedValueOnce(new Response("erro", { status: 500 }));
    await expect(enviarEmailDeInscricaoConfirmada(env, "r1")).resolves.toBe("falhou");
  });

  it("erro inesperado (banco fora) também não lança", async () => {
    const broken = { ...env, DB: { prepare: () => { throw new Error("D1 fora"); } } };
    await expect(enviarEmailDeInscricaoConfirmada(broken, "r1")).resolves.toBe("falhou");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sem a tabela walk_settings, manda mesmo assim, sem data", async () => {
    sqlite.exec("DROP TABLE walk_settings");
    expect(await enviarEmailDeInscricaoConfirmada(env, "r1")).toBe("enviado");
    const text = sentBody().text;
    expect(text).toContain("- Caminhada: Caminhada Quaresmal 2027\n");
  });

  it("em segundo plano: entrega o envio ao waitUntil e não espera por ele", async () => {
    const pendentes: Promise<unknown>[] = [];
    await enviarEmailDeInscricaoConfirmadaEmSegundoPlano({ waitUntil: (p) => pendentes.push(p) }, env, "r1");
    expect(pendentes).toHaveLength(1);
    await expect(pendentes[0]).resolves.toBe("enviado");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

// ---------- registro e reenvio (migration 047) ----------

function estado(id: string) {
  return sqlite
    .prepare(
      `SELECT confirmation_email_sent_at AS sent, confirmation_email_attempts AS attempts,
              confirmation_email_last_attempt_at AS last, confirmation_email_error AS error
         FROM registrations WHERE id = ?`
    )
    .get(id);
}

describe("registro e reenvio do e-mail com QR", () => {
  it("envio que deu certo fica registrado com a data", async () => {
    await enviarEmailDeInscricaoConfirmada(env, "r1");
    const e = estado("r1");
    expect(e.attempts).toBe(1);
    expect(e.sent).toBeGreaterThan(0);
    expect(e.error).toBeNull();
  });

  it("falha fica registrada com o motivo, e o reenvio automático tenta de novo depois da espera", async () => {
    fetchMock.mockResolvedValueOnce(new Response("erro", { status: 500 }));
    expect(await enviarEmailDeInscricaoConfirmada(env, "r1")).toBe("falhou");
    expect(estado("r1")).toMatchObject({ attempts: 1, sent: null, error: "resend_500" });

    // Logo depois: ainda dentro da espera, não reenvia.
    expect(await reenviarEmailsQueFalharam(env)).toBe(0);

    // Passada a espera, reenvia e registra.
    sqlite.prepare("UPDATE registrations SET confirmation_email_last_attempt_at = 0 WHERE id = 'r1'").run();
    expect(await reenviarEmailsQueFalharam(env)).toBe(1);
    expect(estado("r1")).toMatchObject({ attempts: 2, error: null });
    expect(estado("r1").sent).toBeGreaterThan(0);
  });

  it("reenvio automático para depois de 5 tentativas", async () => {
    sqlite
      .prepare(
        "UPDATE registrations SET confirmation_email_attempts = 5, confirmation_email_last_attempt_at = 0 WHERE id = 'r1'"
      )
      .run();
    expect(await reenviarEmailsQueFalharam(env)).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("inscrição paga antes da 047 (0 tentativas) nunca entra no reenvio automático", async () => {
    expect(await reenviarEmailsQueFalharam(env)).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("e-mail já enviado não é reenviado sozinho", async () => {
    await enviarEmailDeInscricaoConfirmada(env, "r1");
    sqlite.prepare("UPDATE registrations SET confirmation_email_last_attempt_at = 0 WHERE id = 'r1'").run();
    fetchMock.mockClear();
    expect(await reenviarEmailsQueFalharam(env)).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("botão do admin reenvia mesmo o que já foi, mas trava clique duplo por um minuto", async () => {
    await enviarEmailDeInscricaoConfirmada(env, "r1");
    sqlite.prepare("UPDATE registrations SET confirmation_email_last_attempt_at = 0 WHERE id = 'r1'").run();
    expect(await enviarEmailDeInscricaoConfirmada(env, "r1", "pagamento", "admin")).toBe("enviado");
    expect(await enviarEmailDeInscricaoConfirmada(env, "r1", "pagamento", "admin")).toBe("aguarde");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("novo pagamento numa linha reaproveitada zera o histórico", async () => {
    sqlite
      .prepare(
        "UPDATE registrations SET confirmation_email_attempts = 5, confirmation_email_sent_at = 1, confirmation_email_error = 'x' WHERE id = 'r1'"
      )
      .run();
    expect(await enviarEmailDeInscricaoConfirmada(env, "r1")).toBe("enviado");
    expect(estado("r1")).toMatchObject({ attempts: 1, error: null });
  });

  it("sem e-mail na inscrição: não tenta e não conta tentativa", async () => {
    expect(await enviarEmailDeInscricaoConfirmada(env, "r5")).toBe("sem_email");
    expect(estado("r5").attempts).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("equipe e cortesia", () => {
  it("equipe recebe o e-mail com o QR, sem falar em PIX nem em Meu Caminho (não tem conta)", async () => {
    expect(await enviarEmailDeInscricaoConfirmada(env, "r4")).toBe("enviado");
    const body = sentBody();
    expect(body.to).toEqual(["equipe@exemplo.com"]);
    expect(body.text).toContain("Sua inscrição na equipe está confirmada.");
    expect(body.text).not.toContain("PIX");
    expect(body.text).not.toContain("Meu Caminho");
    expect(body.text).not.toContain("/meu-qr");
  });

  it("cortesia de peregrino tem a frase de cortesia", () => {
    const email = montarEmailDeConfirmacao({ ...BASE, motivo: "cortesia", semConta: true });
    expect(email.bodyText).toContain("Sua inscrição de cortesia está confirmada.");
    expect(email.bodyHtml).not.toContain("/meu-qr");
  });

  it("reenvio de uma vaga recebida por transferência repete a frase da transferência", async () => {
    fetchMock.mockResolvedValueOnce(new Response("erro", { status: 500 }));
    await enviarEmailDeInscricaoConfirmada(env, "r1", "transferencia");
    sqlite.prepare("UPDATE registrations SET confirmation_email_last_attempt_at = 0 WHERE id = 'r1'").run();
    fetchMock.mockClear();
    expect(await reenviarEmailsQueFalharam(env)).toBe(1);
    expect(sentBody().text).toContain("A vaga que transferiram para você");
  });

  it("reenvio do admin que falha não continua aparecendo como enviado", async () => {
    await enviarEmailDeInscricaoConfirmada(env, "r1");
    sqlite.prepare("UPDATE registrations SET confirmation_email_last_attempt_at = 0 WHERE id = 'r1'").run();
    fetchMock.mockResolvedValueOnce(new Response("erro", { status: 500 }));
    expect(await enviarEmailDeInscricaoConfirmada(env, "r1", "pagamento", "admin")).toBe("falhou");
    expect(estado("r1")).toMatchObject({ sent: null, error: "resend_500" });
  });

  it("reenvio do admin de inscrição paga antes da 047 não afirma que houve PIX", async () => {
    expect(await enviarEmailDeInscricaoConfirmada(env, "r1", "pagamento", "admin")).toBe("enviado");
    const text = sentBody().text;
    expect(text).toContain("Sua inscrição está confirmada.");
    expect(text).not.toContain("PIX");
  });
});
