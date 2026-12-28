// Endpoint: /api/whatsapp/next
//
// Com ?redirect=1 responde 302 direto para o wa.me: é o que os botões do site
// usam (src/utils/whatsapp.ts). Sem ele devolve o JSON de sempre, para as abas
// abertas com a versão anterior do site.

const WA_NUMBERS = [
  "5516982221415",
  "5516999650319",
  "5516999994064",
  "5516992051785",
  "5534992896160",
  "5516999690305",
  "5516999651001",
];
const DEFAULT_MESSAGE = "Olá! Vim pelo site e preciso de ajuda.";

interface Env {
  DB: D1Database;
}


export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;
  const { request } = context;
  try {
    const url = new URL(request.url);
    const message = url.searchParams.get("message") || DEFAULT_MESSAGE;
    const value = await getNextCounter(env.DB);
    const idx = value % WA_NUMBERS.length;
    const phone = WA_NUMBERS[idx];
    const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    return reply(url, { phone, index: idx, waUrl });
  } catch (err) {
    // Fallback: primeiro número
    const url = new URL(request.url);
    const message = url.searchParams.get("message") || DEFAULT_MESSAGE;
    const phone = WA_NUMBERS[0];
    const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    console.error("WA round-robin error", err);
    return reply(url, { phone, index: 0, waUrl, error: true });
  }
};

// Sem cache: resposta guardada repetiria o mesmo atendente.
const NO_STORE = { "Cache-Control": "no-store" };

function reply(url: URL, body: { phone: string; index: number; waUrl: string; error?: boolean }): Response {
  if (url.searchParams.get("redirect") === "1") {
    return new Response(null, { status: 302, headers: { ...NO_STORE, Location: body.waUrl } });
  }
  return new Response(JSON.stringify(body), {
    headers: { ...NO_STORE, "Content-Type": "application/json" },
  });
}

async function getNextCounter(DB: D1Database): Promise<number> {
  await DB.prepare(
    "INSERT INTO whatsapp_round_robin (id, counter) VALUES (1, 0) ON CONFLICT(id) DO NOTHING"
  ).run();

  try {
    const updated = await DB.prepare(
      "UPDATE whatsapp_round_robin SET counter = counter + 1 WHERE id = 1 RETURNING counter"
    ).first<{ counter: number }>();
    if (typeof updated?.counter === "number") {
      return Math.max(updated.counter - 1, 0);
    }
  } catch (error) {
    console.error("WA round-robin update error", error);
  }

  await DB.prepare("UPDATE whatsapp_round_robin SET counter = counter + 1 WHERE id = 1").run();
  const row = await DB.prepare("SELECT counter FROM whatsapp_round_robin WHERE id = 1").first<{
    counter: number;
  }>();
  return typeof row?.counter === "number" ? Math.max(row.counter - 1, 0) : 0;
}
