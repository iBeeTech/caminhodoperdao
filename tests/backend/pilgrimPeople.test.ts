import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../functions/_utils/userAuth", () => ({
  authorizeUserRequest: vi.fn(async (request: Request) => {
    const sub = request.headers.get("x-test-user");
    return sub ? { sub, email: `${sub}@teste` } : new Response("{}", { status: 401 });
  }),
}));

import { buildPeople, isKnownMinor, publicName } from "../../functions/_utils/pilgrimPeople";
import { onRequestGet as getMapa } from "../../functions/api/peregrinos/index";
import { onRequestGet as getFoto } from "../../functions/api/peregrinos/foto/[id]";
import { onRequestGet as getEscolha, onRequestPut as putEscolha } from "../../functions/api/me/mapa";
import { d1, openSqlite } from "./helpers/sqliteD1";

const SCHEMA = `
CREATE TABLE users (
  id TEXT PRIMARY KEY, name TEXT, email TEXT, city TEXT, state TEXT, date_of_birth TEXT,
  email_confirmed_at INTEGER, photo_updated_at INTEGER, is_staff INTEGER NOT NULL DEFAULT 0,
  show_on_map INTEGER NOT NULL DEFAULT 0, map_consent_at INTEGER,
  map_show_profile INTEGER NOT NULL DEFAULT 0, map_profile_consent_at INTEGER, map_public_id TEXT,
  updated_at INTEGER
);
CREATE UNIQUE INDEX idx_users_map_public_id ON users(map_public_id);
CREATE TABLE user_participation_years (user_id TEXT, year INTEGER, source TEXT, created_at INTEGER);
`;

let sqlite: any;
let DB: D1Database;
const fotos = new Map<string, string>();
const KV = { get: async (k: string) => fotos.get(k) ?? null } as unknown as KVNamespace;

function addUser(row: Record<string, unknown>) {
  const cols = Object.keys(row);
  sqlite.prepare(`INSERT INTO users (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run(
    ...cols.map(c => row[c] as any)
  );
}

function ctx(request: Request, params: Record<string, string> = {}) {
  return { request, env: { DB, PROFILE_PHOTO: KV }, params, waitUntil: () => undefined } as any;
}

async function mapa() {
  const r = await getMapa(ctx(new Request("https://x/api/peregrinos")));
  return { status: r.status, cache: r.headers.get("Cache-Control"), body: (await r.json()) as any };
}

async function escolher(user: string, body: unknown) {
  const r = await putEscolha(
    ctx(new Request("https://x/api/me/mapa", { method: "PUT", headers: { "x-test-user": user }, body: JSON.stringify(body) }))
  );
  return { status: r.status, body: (await r.json()) as any };
}

beforeEach(() => {
  sqlite = openSqlite();
  sqlite.exec(SCHEMA);
  DB = d1(sqlite);
  fotos.clear();
});

describe("publicName e isKnownMinor", () => {
  it("mostra só o primeiro nome e o último sobrenome", () => {
    expect(publicName("Cassio Silva Takarada")).toBe("Cassio Takarada");
    expect(publicName("  Ana  ")).toBe("Ana");
    expect(publicName(null)).toBe("Peregrino");
  });

  it("reconhece menor de idade pela data de nascimento", () => {
    const hoje = new Date("2026-12-17T12:00:00Z");
    expect(isKnownMinor("2008-12-18", hoje)).toBe(true);
    expect(isKnownMinor("2008-12-17", hoje)).toBe(false);
    expect(isKnownMinor(null, hoje)).toBe(false);
  });
});

describe("buildPeople", () => {
  it("não deixa sair nada além do que a página mostra", () => {
    const [p] = buildPeople(
      [{ map_public_id: "abcdef0123456789", name: "Ana Maria Souza", city: "Franca", state: "SP",
         date_of_birth: "1990-01-01", photo_updated_at: 5, is_staff: 1 }],
      new Map([["abcdef0123456789", [2025, 2026]]])
    );
    expect(Object.keys(p).sort()).toEqual(
      ["badges", "city", "id", "lat", "lng", "name", "photoUrl", "pointKey", "state", "walks"].sort()
    );
    expect(p).toMatchObject({ name: "Ana Souza", city: "Franca", pointKey: "SP|Franca", walks: 2 });
    expect(p.photoUrl).toBe("/api/peregrinos/foto/abcdef0123456789?v=5");
    expect(p.badges.map(b => b.id)).toContain("servo");
    expect(p.badges.every(b => !("description" in b))).toBe(true);
  });
});

describe("GET /api/peregrinos", () => {
  it("conta quem marcou o mapa mesmo sem ano declarado nem inscrição paga", async () => {
    addUser({ id: "u1", name: "Cassio Silva Takarada", city: "Franca", state: "SP", email_confirmed_at: 1, show_on_map: 1 });
    const { body, cache } = await mapa();
    expect(body.total).toBe(1);
    expect(body.points[0]).toMatchObject({ city: "Franca", state: "SP", count: 1 });
    expect(body.people).toEqual([]);
    expect(cache).toBe("public, max-age=60");
  });

  it("deixa de fora e-mail não confirmado e quem não marcou", async () => {
    addUser({ id: "u1", city: "Franca", state: "SP", show_on_map: 1 });
    addUser({ id: "u2", city: "Franca", state: "SP", email_confirmed_at: 1 });
    expect((await mapa()).body.total).toBe(0);
  });

  it("quem marcou só a versão antiga aparece na contagem, mas não com foto", async () => {
    addUser({ id: "u1", city: "Franca", state: "SP", email_confirmed_at: 1, show_on_map: 1, map_public_id: "0000000000000001" });
    const { body } = await mapa();
    expect(body.total).toBe(1);
    expect(body.people).toEqual([]);
  });

  it("mostra com foto quem aceitou o texto novo, mas nunca menor de idade", async () => {
    addUser({ id: "u1", name: "Ana Souza", city: "Franca", state: "SP", email_confirmed_at: 1, show_on_map: 1,
              map_show_profile: 1, map_public_id: "0000000000000001", date_of_birth: "1990-01-01", email: "ana@x" });
    addUser({ id: "u2", name: "Bia Lima", city: "Franca", state: "SP", email_confirmed_at: 1, show_on_map: 1,
              map_show_profile: 1, map_public_id: "0000000000000002", date_of_birth: "2015-01-01" });
    sqlite.prepare("INSERT INTO user_participation_years VALUES ('u1', 2026, 'declarado', 1)").run();
    const { body } = await mapa();
    expect(body.total).toBe(2);
    expect(body.people).toHaveLength(1);
    expect(body.people[0]).toMatchObject({ name: "Ana Souza", walks: 1 });
    expect(JSON.stringify(body)).not.toContain("ana@x");
    expect(JSON.stringify(body)).not.toContain("u1");
  });
});

describe("PUT /api/me/mapa", () => {
  beforeEach(() => {
    addUser({ id: "u1", name: "Ana Souza", city: "Franca", state: "SP", email_confirmed_at: 1, date_of_birth: "1990-01-01" });
  });

  it("a tela antiga, que manda só showOnMap, não liga a foto", async () => {
    const r = await escolher("u1", { showOnMap: true });
    expect(r.body).toMatchObject({ showOnMap: true, showProfile: false });
    expect(sqlite.prepare("SELECT map_public_id FROM users").get().map_public_id).toBeNull();
  });

  it("aceitar o texto novo cria o id público; desligar o mapa apaga tudo", async () => {
    const ligado = await escolher("u1", { showOnMap: true, showProfile: true });
    expect(ligado.body).toMatchObject({ showOnMap: true, showProfile: true });
    const id = sqlite.prepare("SELECT map_public_id FROM users").get().map_public_id;
    expect(id).toMatch(/^[0-9a-f]{16}$/);

    // A tela antiga mexendo só no mapa mantém a escolha de foto e o mesmo id.
    await escolher("u1", { showOnMap: true });
    expect(sqlite.prepare("SELECT map_public_id, map_show_profile FROM users").get()).toMatchObject({
      map_public_id: id,
      map_show_profile: 1,
    });

    await escolher("u1", { showOnMap: false });
    expect(sqlite.prepare("SELECT show_on_map, map_show_profile, map_public_id FROM users").get()).toMatchObject({
      show_on_map: 0,
      map_show_profile: 0,
      map_public_id: null,
    });
  });

  it("menor de idade não pode ligar a foto", async () => {
    sqlite.prepare("UPDATE users SET date_of_birth = '2015-01-01'").run();
    const r = await escolher("u1", { showOnMap: true, showProfile: true });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("map_profile_minor");
  });

  it("devolve a escolha atual", async () => {
    const r = await getEscolha(ctx(new Request("https://x/api/me/mapa", { headers: { "x-test-user": "u1" } })));
    expect(await r.json()).toMatchObject({ showOnMap: false, showProfile: false, hasPhoto: false, city: "Franca" });
  });
});

describe("GET /api/peregrinos/foto/:id", () => {
  const JPEG = "data:image/jpeg;base64," + btoa("jpeg-bytes");

  it("serve a foto de quem aceitou e para de servir quando a pessoa sai", async () => {
    addUser({ id: "u1", city: "Franca", state: "SP", email_confirmed_at: 1, date_of_birth: "1990-01-01" });
    fotos.set("photo:u1", JPEG);
    await escolher("u1", { showOnMap: true, showProfile: true });
    const id = sqlite.prepare("SELECT map_public_id FROM users").get().map_public_id;

    const ok = await getFoto(ctx(new Request(`https://x/api/peregrinos/foto/${id}`), { id }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Content-Type")).toBe("image/jpeg");

    await escolher("u1", { showOnMap: true, showProfile: false });
    const fora = await getFoto(ctx(new Request(`https://x/api/peregrinos/foto/${id}`), { id }));
    expect(fora.status).toBe(404);
  });

  it("não serve foto pelo id do usuário nem de quem só marcou a versão antiga", async () => {
    addUser({ id: "u1", city: "Franca", state: "SP", email_confirmed_at: 1, show_on_map: 1, map_public_id: "0000000000000001" });
    fotos.set("photo:u1", JPEG);
    expect((await getFoto(ctx(new Request("https://x"), { id: "u1" }))).status).toBe(404);
    expect((await getFoto(ctx(new Request("https://x"), { id: "0000000000000001" }))).status).toBe(404);
  });
});

describe("dados simulados do mapa", () => {
  it("só abrem no preview, nunca nos endereços da produção", async () => {
    const { isDemoRequested, demoPilgrimMap } = await import("../../src/pages/Peregrinos/demo");
    expect(isDemoRequested("?demo=1", "feat-mapa-fotos.caminhadadoperdaodeassis.pages.dev")).toBe(true);
    expect(isDemoRequested("?demo=1", "c871f4d9.caminhadadoperdaodeassis.pages.dev")).toBe(true);
    expect(isDemoRequested("?demo=1", "localhost")).toBe(true);
    for (const prod of ["caminhodoperdao.com.br", "www.caminhodoperdao.com", "caminhadadoperdaodeassis.pages.dev",
                        "main.caminhadadoperdaodeassis.pages.dev"]) {
      expect(isDemoRequested("?demo=1", prod)).toBe(false);
    }
    expect(isDemoRequested("", "feat-x.caminhodoperdao.pages.dev")).toBe(false);

    const demo = demoPilgrimMap();
    const total = demo.points.reduce((soma, p) => soma + p.count, 0);
    expect(demo.total).toBe(total);
    for (const p of demo.people) {
      const ponto = demo.points.find(q => `${q.state}|${q.city}` === p.pointKey);
      expect(ponto).toBeDefined();
    }
  });
});
