import React from "react";
import AuthNotice from "../AuthNotice";
import { getAdminToken } from "../../../utils/auth/adminSession";
import { isSuperAdmin } from "../../../utils/auth/superAdmin";
import { checkinQrUrl } from "../../../utils/checkin/qrToken";

/**
 * Cortesias com QR (pedido de 18/12/2026), só para o admin geral.
 *
 * Cria a inscrição já paga, sem PIX, e mostra o QR do credenciamento para
 * baixar e mandar. Com e-mail, a pessoa recebe o mesmo e-mail com o QR de quem
 * paga. A lista embaixo traz as cortesias e a equipe da caminhada em
 * andamento, para baixar o QR de novo ou reenviar o e-mail.
 */

export interface Cortesia {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  registration_number: string | null;
  is_staff: number;
  sleep_at_monastery: number;
  checkin_token: string | null;
  checked_in_at: string | null;
  confirmation_email_sent_at: number | null;
  confirmation_email_error: string | null;
}

interface Created {
  name: string;
  registrationNumber: string;
  checkinToken: string;
  equipe: boolean;
  emailQueued: boolean;
  /** Outras inscrições ativas nesta caminhada com o mesmo e-mail. */
  sameEmailActive?: number;
  capacity: {
    pilgrims: number;
    pilgrimLimit: number;
    staff: number;
    staffLimit: number;
    sleepers: number;
    sleepLimit: number;
  };
}

const s: Record<string, React.CSSProperties> = {
  page: { padding: "24px 20px 60px", maxWidth: 720, margin: "0 auto" },
  title: { fontSize: 24, margin: "0 0 6px", color: "#1d1d1f" },
  subtitle: { margin: "0 0 24px", color: "#4b5563", fontSize: 14, lineHeight: 1.5 },
  card: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 20, marginBottom: 20 },
  field: { marginBottom: 16 },
  label: { display: "block", fontWeight: 700, fontSize: 14, color: "#1d1d1f", marginBottom: 6 },
  input: {
    width: "100%",
    padding: "0.6rem 0.75rem",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    fontSize: 15,
    boxSizing: "border-box",
  },
  checkRow: { display: "flex", alignItems: "center", gap: 10, marginBottom: 12 },
  hint: { color: "#6b7280", fontSize: 13, margin: "4px 0 0", lineHeight: 1.5 },
  button: {
    width: "100%",
    padding: "0.7rem 1rem",
    borderRadius: 8,
    border: "1px solid #1f7a3d",
    background: "#1f7a3d",
    color: "#fff",
    fontWeight: 700,
    fontSize: "1rem",
    cursor: "pointer",
  },
  small: {
    padding: "0.35rem 0.7rem",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    background: "#fff",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    color: "#1d1d1f",
    textDecoration: "none",
    display: "inline-block",
  },
  error: {
    background: "#fef2f2",
    border: "1px solid #fecaca",
    borderRadius: 8,
    padding: 12,
    color: "#991b1b",
    fontSize: 14,
    marginBottom: 16,
  },
  success: {
    background: "#f0fdf4",
    border: "1px solid #bbf7d0",
    borderRadius: 12,
    padding: 16,
    color: "#14532d",
    lineHeight: 1.6,
    marginBottom: 20,
    textAlign: "center",
  },
  row: { display: "flex", gap: 14, alignItems: "center", padding: "12px 0", borderTop: "1px solid #f3f4f6" },
  rowName: { fontWeight: 700, color: "#1d1d1f" },
  rowMeta: { fontSize: 13, color: "#6b7280", lineHeight: 1.5 },
  qrImg: { width: 220, height: 220, display: "block", margin: "12px auto" },
};

type QrModule = { toDataURL: (text: string, options?: Record<string, unknown>) => Promise<string> };

/** QR como imagem (data URL), com as mesmas opções do QR do peregrino. */
export async function drawQr(token: string): Promise<string> {
  const mod = await import("qrcode");
  const lib = ((mod as unknown as { default?: QrModule }).default ?? mod) as QrModule;
  return lib.toDataURL(checkinQrUrl(token), {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 640,
    color: { dark: "#000000", light: "#ffffff" },
  });
}

const QrImage: React.FC<{ token: string; name: string; number: string | null }> = ({ token, name, number }) => {
  const [src, setSrc] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    setFailed(false);
    drawQr(token)
      .then(url => alive && setSrc(url))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [token]);
  if (failed) return <p style={s.hint}>Não foi possível desenhar o QR. Recarregue a página.</p>;
  if (!src) return <p style={s.hint}>Desenhando o QR…</p>;
  return (
    <>
      <img src={src} alt={`QR code do credenciamento de ${name}`} style={s.qrImg} />
      <a href={src} download={`qr-${number || "cortesia"}.png`} style={s.small}>
        Baixar QR
      </a>
    </>
  );
};

function emailStatus(c: Cortesia): string {
  if (!c.email) return "Sem e-mail: baixe o QR e mande para a pessoa.";
  if (c.confirmation_email_sent_at) {
    return `E-mail com QR enviado em ${new Date(c.confirmation_email_sent_at).toLocaleDateString("pt-BR")}.`;
  }
  if (c.confirmation_email_error) return "O e-mail com QR falhou. Tente reenviar.";
  return "E-mail com QR ainda não enviado.";
}

const AdminCortesias: React.FC = () => {
  const token = getAdminToken();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [equipe, setEquipe] = React.useState(false);
  const [sleep, setSleep] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [created, setCreated] = React.useState<Created | null>(null);
  const [list, setList] = React.useState<Cortesia[]>([]);
  const [openQr, setOpenQr] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [resending, setResending] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!token) return;
    const res = await fetch(`/api/admin/cortesia?t=${Date.now()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = (await res.json()) as { cortesias: Cortesia[] };
      setList(data.cortesias ?? []);
    }
  }, [token]);

  React.useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  if (!token) return <AuthNotice />;
  if (!isSuperAdmin()) {
    return (
      <div style={s.page}>
        <h1 style={s.title}>Cortesias</h1>
        <p style={s.subtitle}>Só o admin geral cria cortesias.</p>
      </div>
    );
  }

  const canSubmit = name.trim().length >= 3 && !saving;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    setCreated(null);
    try {
      const res = await fetch("/api/admin/cortesia", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.replace(/\D/g, ""),
          equipe,
          sleepAtMonastery: sleep,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Created & { error?: string };
      if (!res.ok) {
        if (data.error === "invalid_name") setError("Nome muito curto.");
        else if (data.error === "invalid_email") setError("E-mail inválido.");
        else if (data.error === "invalid_phone") setError("Telefone inválido. Use DDD + número.");
        else if (data.error === "forbidden_not_super_admin") setError("Só o admin geral cria cortesias.");
        else setError("Não foi possível criar a cortesia. Tente de novo.");
        return;
      }
      setCreated(data);
      setName("");
      setEmail("");
      setPhone("");
      setEquipe(false);
      setSleep(false);
      await load();
    } catch {
      setError("Falha de conexão. Tente de novo.");
    } finally {
      setSaving(false);
    }
  };

  const resend = async (c: Cortesia) => {
    if (resending) return;
    setResending(c.id);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/registration-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id: c.id }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) setNotice(`E-mail com QR reenviado para ${c.name}.`);
      else if (data.error === "too_soon") setNotice("Acabou de ser enviado. Espere um minuto para reenviar.");
      else setNotice(`O e-mail para ${c.name} não saiu. Tente de novo em alguns minutos.`);
      await load();
    } catch {
      setNotice("Falha de conexão. Tente de novo.");
    } finally {
      setResending(null);
    }
  };

  const cap = created?.capacity;

  return (
    <div style={s.page}>
      <h1 style={s.title}>Cortesias com QR</h1>
      <p style={s.subtitle}>
        A inscrição já nasce paga, sem PIX, com o QR do credenciamento. Peregrino de cortesia{" "}
        <strong>ocupa vaga de peregrino</strong>; equipe fica no limite da equipe.
      </p>

      <p style={s.subtitle}>
        Quem é da equipe e tem login não precisa de cortesia: marque a conta como staff em{" "}
        <a href="/admin/contas">Contas e papéis</a> e a pessoa se inscreve de graça.
      </p>

      {created && (
        <div style={s.success} role="status">
          <strong>Cortesia de {created.name} criada.</strong>
          <br />
          Número: <strong>{created.registrationNumber}</strong>
          {created.emailQueued ? <div>O e-mail com o QR está a caminho.</div> : null}
          {created.sameEmailActive ? (
            <div style={{ ...s.error, marginTop: 10 }}>
              Esse e-mail já tem {created.sameEmailActive} inscrição(ões) nesta caminhada. Confira em
              Inscritos se a pessoa não ficou com duas vagas.
            </div>
          ) : null}
          <QrImage token={created.checkinToken} name={created.name} number={created.registrationNumber} />
          {cap && (
            <div style={{ fontSize: 13, marginTop: 10 }}>
              Peregrinos: {cap.pilgrims} de {cap.pilgrimLimit} · Equipe: {cap.staff} de {cap.staffLimit}
            </div>
          )}
          {cap && cap.pilgrims > cap.pilgrimLimit && (
            <div style={{ ...s.error, marginTop: 10 }}>A lotação de peregrinos passou do limite.</div>
          )}
          {cap && cap.sleepers > cap.sleepLimit && (
            <div style={{ ...s.error, marginTop: 10 }}>As camas do mosteiro passaram do limite.</div>
          )}
        </div>
      )}

      <form style={s.card} onSubmit={submit}>
        {error && <div style={s.error}>{error}</div>}
        <div style={s.field}>
          <label style={s.label} htmlFor="cortesia-name">
            Nome completo
          </label>
          <input id="cortesia-name" style={s.input} value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
        </div>
        <div style={s.field}>
          <label style={s.label} htmlFor="cortesia-email">
            E-mail (opcional)
          </label>
          <input
            id="cortesia-email"
            style={s.input}
            value={email}
            onChange={e => setEmail(e.target.value)}
            inputMode="email"
            autoComplete="off"
          />
          <p style={s.hint}>Com e-mail, a pessoa recebe o QR por e-mail. Sem e-mail, baixe o QR aqui.</p>
        </div>
        <div style={s.field}>
          <label style={s.label} htmlFor="cortesia-phone">
            Telefone (opcional)
          </label>
          <input
            id="cortesia-phone"
            style={s.input}
            value={phone}
            onChange={e => setPhone(e.target.value)}
            inputMode="tel"
            autoComplete="off"
          />
        </div>
        <div style={s.checkRow}>
          <input id="cortesia-equipe" type="checkbox" checked={equipe} onChange={e => setEquipe(e.target.checked)} />
          <label htmlFor="cortesia-equipe">É da equipe (não ocupa vaga de peregrino)</label>
        </div>
        <div style={s.checkRow}>
          <input id="cortesia-sleep" type="checkbox" checked={sleep} onChange={e => setSleep(e.target.checked)} />
          <label htmlFor="cortesia-sleep">Vai dormir no mosteiro</label>
        </div>
        <button type="submit" style={{ ...s.button, ...(canSubmit ? {} : { opacity: 0.6 }) }} disabled={!canSubmit}>
          {saving ? "Criando..." : "Criar cortesia com QR"}
        </button>
      </form>

      <div style={s.card}>
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>Cortesias e equipe desta caminhada ({list.length})</h2>
        {notice && <p style={{ ...s.hint, color: "#1d1d1f" }}>{notice}</p>}
        {list.length === 0 && <p style={s.hint}>Nenhuma ainda.</p>}
        {list.map(c => (
          <div key={c.id}>
            <div style={s.row}>
              <div style={{ flex: 1 }}>
                <div style={s.rowName}>
                  {c.name} {c.is_staff === 1 ? "· Equipe" : "· Cortesia"}
                </div>
                <div style={s.rowMeta}>
                  {c.registration_number || "—"} · {c.email || "sem e-mail"}
                  {c.checked_in_at ? " · já credenciado" : ""}
                  <br />
                  {emailStatus(c)}
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {c.checkin_token && (
                  <button type="button" style={s.small} onClick={() => setOpenQr(openQr === c.id ? null : c.id)}>
                    {openQr === c.id ? "Fechar QR" : "Ver QR"}
                  </button>
                )}
                {c.email && (
                  <button type="button" style={s.small} onClick={() => resend(c)} disabled={resending !== null}>
                    {resending === c.id ? "Enviando..." : "Reenviar e-mail"}
                  </button>
                )}
              </div>
            </div>
            {openQr === c.id && c.checkin_token && (
              <div style={{ textAlign: "center", paddingBottom: 12 }}>
                <QrImage token={c.checkin_token} name={c.name} number={c.registration_number} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default AdminCortesias;
