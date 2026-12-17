import React from "react";

/**
 * PIX pagos em inscrições já canceladas (migration 043). Decidido em
 * 17/12/2026: esses casos não reativam sozinhos, porque a vaga pode já ser de
 * outra pessoa. A organização escolhe aqui entre reativar e estornar.
 * Só aparece quando há caso esperando decisão.
 */
interface LatePayment {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  event_year: number | null;
  walk: string | null;
  late_payment_at: string;
  amount_cents: number | null;
}

const box: React.CSSProperties = {
  border: "2px solid #fecaca", background: "#fef2f2", borderRadius: 14,
  padding: "0.9rem 1.1rem", marginBottom: "1rem",
};
const row: React.CSSProperties = {
  display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap",
  borderTop: "1px solid #fecaca", padding: "0.6rem 0",
};
const btn = (bg: string): React.CSSProperties => ({
  padding: "0.45rem 0.9rem", borderRadius: 8, border: "none", background: bg,
  color: "#fff", fontWeight: 700, cursor: "pointer", fontSize: "0.85rem",
});

const brl = (cents: number | null) =>
  cents == null ? "valor não encontrado" : (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const LatePaymentsPanel: React.FC<{ token: string; onChanged: () => void }> = ({ token, onChanged }) => {
  const [items, setItems] = React.useState<LatePayment[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    fetch(`/api/admin/late-payments?t=${Date.now()}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (!r.ok) {
          setMsg("Não deu para carregar os pagamentos que chegaram depois do cancelamento.");
          return;
        }
        const d = await r.json();
        setItems(d.latePayments ?? []);
      })
      .catch(() => setMsg("Não deu para carregar os pagamentos que chegaram depois do cancelamento."));
  }, [token]);

  React.useEffect(() => {
    load();
  }, [load]);

  const resolve = async (item: LatePayment, action: "reativar" | "estornar") => {
    const pergunta =
      action === "reativar"
        ? `Reativar a inscrição de ${item.name}? Ela volta a ocupar uma vaga paga, mesmo que as vagas já estejam esgotadas.`
        : `Estornar o PIX de ${item.name}? Vai para a lista de Estornos para devolver o dinheiro.`;
    if (!window.confirm(pergunta)) return;
    setBusy(item.id);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/late-payments", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(
          res.status === 401 || res.status === 403
            ? "Só o admin geral pode decidir estes casos."
            : data.error === "already_resolved"
              ? "Outra pessoa já decidiu este caso."
              : data.error === "refund_failed"
                ? "Não deu para criar o estorno. Tente de novo."
                : "Não deu para salvar a decisão."
        );
      } else {
        setMsg(
          action === "reativar"
            ? `${item.name} reativada com o número ${data.registrationNumber}.`
            : `Estorno de ${item.name} criado na tela de Estornos.`
        );
        onChanged();
      }
    } catch {
      setMsg("Não deu para salvar a decisão.");
    } finally {
      setBusy(null);
      load();
    }
  };

  if (!items.length && !msg) return null;

  return (
    <section style={box} aria-label="Pagamentos depois do cancelamento">
      <strong style={{ color: "#991b1b" }}>
        {items.length} {items.length === 1 ? "pagamento chegou" : "pagamentos chegaram"} depois do cancelamento da inscrição
      </strong>
      <p style={{ margin: "0.3rem 0 0.5rem", fontSize: "0.85rem", color: "#7f1d1d" }}>
        O dinheiro entrou, mas a vaga pode já ser de outra pessoa. Reative ou estorne.
      </p>
      {msg && <p style={{ margin: "0 0 0.5rem", fontWeight: 600, color: "#4338ca" }}>{msg}</p>}
      {items.map((item) => (
        <div key={item.id} style={row}>
          <div style={{ flex: "1 1 220px" }}>
            <div style={{ fontWeight: 700 }}>{item.name}</div>
            <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>
              {[item.email, item.phone].filter(Boolean).join(" · ")}
            </div>
            <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>
              {brl(item.amount_cents)} · pago em {new Date(item.late_payment_at).toLocaleString("pt-BR")}
            </div>
          </div>
          <button style={btn("#1f7a3d")} disabled={busy === item.id} onClick={() => resolve(item, "reativar")}>
            Reativar
          </button>
          <button style={btn("#b91c1c")} disabled={busy === item.id} onClick={() => resolve(item, "estornar")}>
            Estornar
          </button>
        </div>
      ))}
    </section>
  );
};

export default LatePaymentsPanel;
