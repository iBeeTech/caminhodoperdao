import React from "react";
import { origemDoSite } from "../../../utils/pwa/adminApp";

/**
 * Link da equipe (/staff?c=CÓDIGO), dentro de /admin/cortesias, só para o
 * admin geral. Sem código, o /staff fica fechado. Gerar um código novo
 * invalida o link anterior na hora (functions/_utils/staffCode.ts).
 */

const s: Record<string, React.CSSProperties> = {
  card: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 20, marginBottom: 20 },
  title: { fontSize: 18, margin: "0 0 4px", color: "#1d1d1f" },
  hint: { color: "#6b7280", fontSize: 13, margin: "4px 0 12px", lineHeight: 1.5 },
  link: {
    fontFamily: "monospace",
    fontSize: 14,
    background: "#f5f3ef",
    padding: "8px 10px",
    borderRadius: 8,
    wordBreak: "break-all",
    marginBottom: 12,
  },
  row: { display: "flex", gap: 8, flexWrap: "wrap" },
  button: {
    padding: "0.45rem 0.8rem",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    background: "#fff",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
  },
  primary: { background: "#1f7a3d", borderColor: "#1f7a3d", color: "#fff" },
};

export function staffLink(code: string, origin: string = origemDoSite()): string {
  return `${origin}/staff?c=${encodeURIComponent(code)}`;
}

const StaffLinkCard: React.FC<{ token: string }> = ({ token }) => {
  // undefined = carregando; "error" = não deu para ler (não é "desligado").
  const [code, setCode] = React.useState<string | null | undefined | "error">(undefined);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    setCode(undefined);
    fetch(`/api/admin/staff-code?t=${Date.now()}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async r => {
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as { code: string | null };
        setCode(d.code ?? null);
      })
      .catch(() => setCode("error"));
  }, [token]);

  React.useEffect(load, [load]);

  const act = async (action: "generate" | "disable") => {
    if (code === "error" || code === undefined) return;
    if (action === "generate" && code && !window.confirm("O link atual da equipe vai parar de funcionar. Gerar um novo?")) return;
    if (action === "disable" && !window.confirm("Desligar o link da equipe? Ninguém mais se inscreve como equipe até você gerar outro.")) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/admin/staff-code", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action }),
      });
      if (!r.ok) {
        setMsg("Não deu certo. Tente de novo.");
        return;
      }
      const d = (await r.json()) as { code: string | null };
      setCode(d.code);
      setMsg(d.code ? "Link novo pronto. Mande para a equipe." : "Link da equipe desligado.");
    } catch {
      setMsg("Falha de conexão. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!code || code === "error") return;
    try {
      await navigator.clipboard.writeText(staffLink(code));
      setMsg("Link copiado.");
    } catch {
      setMsg("Não consegui copiar. Selecione o link e copie à mão.");
    }
  };

  return (
    <div style={s.card}>
      <h2 style={s.title}>Link da equipe</h2>
      <p style={s.hint}>
        Só quem tem este link (ou o código) se inscreve como equipe em /staff. Gerar um código novo
        desliga o link antigo.
      </p>
      {code === undefined ? (
        <p style={s.hint}>Carregando…</p>
      ) : code === "error" ? (
        <>
          <p style={s.hint}>Não consegui ler o código da equipe agora.</p>
          <button type="button" style={s.button} onClick={load}>
            Tentar de novo
          </button>
        </>
      ) : code ? (
        <>
          <div style={s.link}>{staffLink(code)}</div>
          <p style={s.hint}>
            Código: <strong>{code}</strong>
          </p>
          <div style={s.row}>
            <button type="button" style={{ ...s.button, ...s.primary }} onClick={copy} disabled={busy}>
              Copiar link
            </button>
            <button type="button" style={s.button} onClick={() => act("generate")} disabled={busy}>
              Gerar código novo
            </button>
            <button type="button" style={s.button} onClick={() => act("disable")} disabled={busy}>
              Desligar o link
            </button>
          </div>
        </>
      ) : (
        <>
          <p style={s.hint}>O link da equipe está desligado: ninguém se inscreve como equipe agora.</p>
          <button type="button" style={{ ...s.button, ...s.primary }} onClick={() => act("generate")} disabled={busy}>
            Gerar link da equipe
          </button>
        </>
      )}
      {msg && <p style={{ ...s.hint, color: "#1d1d1f", marginTop: 10 }}>{msg}</p>}
    </div>
  );
};

export default StaffLinkCard;
