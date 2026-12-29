import React from "react";
import { isSuperAdmin } from "../../../utils/auth/superAdmin";

/**
 * `/admin/contas` — quem tem login no site e qual é o papel de cada um.
 *
 * ⚠️ MARCAR AQUI NÃO ABRE O PAINEL. `admin` identifica a pessoa como admin do
 * evento; quem entra em `/admin` continua sendo a conta em `admin_users`. A
 * unificação dos dois logins é frente própria (Planning.md, bloco 1) — até lá,
 * conceder o papel aqui e criar a conta de admin lá são dois passos.
 *
 * A tela inteira é do ADMIN GERAL. Quem pode promover alguém a admin pode tudo,
 * e o servidor (`authorizeSuperAdminRequest`) recusa qualquer outro — esconder
 * aqui é só para o admin comum não bater numa porta trancada.
 */

const STORAGE_KEY = "admin_jwt";

interface Account {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  is_staff: number;
  is_admin: number;
  email_confirmed_at: number | null;
  role_updated_at: number | null;
  role_updated_by: string | null;
  created_at: number;
  registration_status?: string | null;
  registration_is_staff?: number | null;
  registration_provider?: string | null;
}

/** O que o servidor fez com a inscrição ao mudar o papel (staffAccount.ts). */
const CHANGE_MESSAGE: Record<string, string> = {
  confirmed_free:
    "A inscrição estava esperando pagamento: agora é de staff, gratuita e confirmada. O PIX antigo foi apagado e o e-mail com o QR está a caminho.",
  converted_paid:
    "A inscrição já estava paga e agora conta como staff, liberando uma vaga de peregrino. O dinheiro NÃO foi devolvido: se quiser devolver, combine o PIX com a pessoa.",
  canceled_free:
    "A inscrição gratuita de staff foi cancelada. Para caminhar, a pessoa precisa se inscrever de novo e pagar.",
  restored_paid: "A inscrição paga voltou a contar nas vagas de peregrino.",
};

const CHANGE_WARNING: Record<string, string> = {
  payment_in_progress:
    "O papel foi salvo, mas a inscrição não mudou: o PIX não pôde ser apagado (talvez tenha acabado de ser pago). Espere uns minutos e use “Ajustar inscrição”.",
  transfer_in_progress:
    "O papel foi salvo, mas a inscrição não mudou: há uma transferência em andamento. Quando a pessoa desistir dela, use “Ajustar inscrição”.",
  checked_in:
    "O papel foi salvo, mas a inscrição continua de staff: a pessoa já passou pelo credenciamento.",
  failed: "O papel foi salvo, mas deu erro ao ajustar a inscrição. Use “Ajustar inscrição” para tentar de novo.",
};

function registrationLabel(account: Account): string {
  if (!account.registration_status) return "sem inscrição";
  const kind = account.registration_is_staff === 1 ? "inscrição de staff" : "inscrição de peregrino";
  return `${kind}, ${account.registration_status === "PAID" ? "confirmada" : "aguardando pagamento"}`;
}

/** Papel e inscrição não batem: um ajuste anterior não foi até o fim. */
function needsAdjust(account: Account): boolean {
  return (
    Boolean(account.registration_status) &&
    account.is_staff !== (account.registration_is_staff ?? 0)
  );
}

const s: Record<string, React.CSSProperties> = {
  page: { maxWidth: 1000, margin: "0 auto", padding: "1rem", fontFamily: "sans-serif" },
  title: { fontSize: "1.4rem", margin: "0 0 0.25rem" },
  help: { color: "#6b7280", fontSize: "0.9rem", lineHeight: 1.6, margin: "0 0 1rem" },
  warn: {
    background: "#fffbeb",
    border: "1px solid #fde68a",
    borderRadius: 10,
    padding: "0.7rem 0.9rem",
    color: "#92400e",
    fontSize: "0.86rem",
    lineHeight: 1.5,
    marginBottom: "1rem",
  },
  search: {
    width: "100%",
    padding: "0.6rem 0.8rem",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    fontSize: "0.95rem",
    marginBottom: "1rem",
    boxSizing: "border-box",
  },
  card: {
    border: "1px solid #e5e7eb",
    borderRadius: 12,
    padding: "0.85rem 1rem",
    marginBottom: 10,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 12,
  },
  who: { flex: "1 1 240px", minWidth: 200 },
  name: { fontWeight: 700, fontSize: "0.98rem", margin: 0 },
  email: { color: "#6b7280", fontSize: "0.84rem", margin: "2px 0 0", wordBreak: "break-all" },
  meta: { color: "#9ca3af", fontSize: "0.76rem", margin: "4px 0 0" },
  toggles: { display: "flex", gap: 16, alignItems: "center" },
  toggle: { display: "flex", alignItems: "center", gap: 6, fontSize: "0.88rem", fontWeight: 600 },
  tag: {
    display: "inline-block",
    padding: "0.15rem 0.6rem",
    borderRadius: 999,
    fontWeight: 700,
    fontSize: "0.74rem",
    marginLeft: 6,
  },
  tagAdmin: { color: "#5b3d05", background: "#fde9b0", border: "1px solid #c8930f" },
  tagStaff: { color: "#1e3a8a", background: "#dbeafe", border: "1px solid #bfdbfe" },
  tagPending: { color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca" },
  empty: { color: "#777", padding: "1.5rem 0" },
  adminBox: {
    border: "1px solid #e5e7eb",
    borderRadius: 14,
    padding: "16px 18px",
    background: "#fff",
    marginBottom: "1.5rem",
    boxShadow: "0 6px 18px rgba(0,0,0,0.05)",
  },
  adminTitle: { fontSize: "1.05rem", margin: "0 0 4px", color: "#1d2c5e" },
  adminHelp: { color: "#6b7280", fontSize: "0.86rem", margin: "0 0 12px", lineHeight: 1.5 },
  adminRow: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" },
  addButton: {
    padding: "0.6rem 1.1rem",
    borderRadius: 10,
    border: "none",
    background: "#1d2c5e",
    color: "#fff",
    fontWeight: 700,
    fontSize: "0.9rem",
    cursor: "pointer",
  },
  created: {
    background: "#f0fdf4",
    border: "1px solid #bbf7d0",
    borderRadius: 10,
    padding: 12,
    color: "#14532d",
    fontSize: "0.86rem",
    marginBottom: 12,
    lineHeight: 1.5,
  },
  tempPassword: {
    fontFamily: "monospace",
    fontSize: "1.15rem",
    fontWeight: 800,
    letterSpacing: 1,
    margin: "6px 0",
  },
  error: {
    background: "#fef2f2",
    border: "1px solid #fecaca",
    borderRadius: 8,
    padding: 12,
    color: "#7f1d1d",
    fontSize: "0.9rem",
    marginBottom: "1rem",
  },
};

/**
 * Criação de conta do PAINEL. Veio da tela de planilhas, onde não tinha nada a
 * ver com o assunto — aqui fica ao lado do resto que é gente e permissão.
 *
 * ⚠️ É outra coisa do papel "admin" logo abaixo. Este cria conta em
 * `admin_users`, que é o que abre `/admin`. O papel na lista marca quem a pessoa
 * é no evento e NÃO abre o painel (ver Planning.md, bloco 1).
 */
const NewAdminSection: React.FC<{ token: string | null; superAdmin: boolean }> = ({
  token,
  superAdmin,
}) => {
  const [email, setEmail] = React.useState("");
  const [isBusy, setIsBusy] = React.useState(false);
  const [created, setCreated] = React.useState<{ email: string; tempPassword: string } | null>(
    null
  );
  const [error, setError] = React.useState<string | null>(null);

  if (!superAdmin) return null;

  const submit = async () => {
    setIsBusy(true);
    setError(null);
    setCreated(null);
    try {
      const response = await fetch("/api/admin/create", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        created?: boolean;
        reason?: string;
        email?: string;
        tempPassword?: string;
      };

      if (!response.ok) {
        setError(response.status === 403 ? "Só o admin geral pode criar admins." : "Não foi possível criar.");
        return;
      }
      if (!data.created) {
        setError(data.reason === "already_exists" ? "Já existe admin com este e-mail." : "Não foi possível criar.");
        return;
      }
      setCreated({ email: data.email ?? email, tempPassword: data.tempPassword ?? "" });
      setEmail("");
    } catch {
      setError("Falha de conexão.");
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section style={s.adminBox}>
      <h2 style={s.adminTitle}>Criar conta de admin do painel</h2>
      <p style={s.adminHelp}>
        Dá acesso a <code>/admin</code>. A senha nasce aleatória e a pessoa é obrigada a
        trocá-la no primeiro acesso — não existe senha padrão.
      </p>

      {error && <div style={s.error}>{error}</div>}

      {created && (
        <div style={s.created}>
          <p style={{ margin: 0 }}>
            Conta criada para <strong>{created.email}</strong>. Senha temporária:
          </p>
          <p style={s.tempPassword}>{created.tempPassword}</p>
          <p style={{ margin: 0, fontSize: "0.8rem" }}>
            Anote agora: ela <strong>não aparece de novo</strong>. Passe por um canal
            direto, nunca em grupo.
          </p>
        </div>
      )}

      <div style={s.adminRow}>
        <input
          style={s.search}
          placeholder="e-mail do novo admin"
          value={email}
          onChange={event => setEmail(event.target.value)}
          type="email"
        />
        <button
          type="button"
          style={{ ...s.addButton, ...(email.includes("@") && !isBusy ? {} : { opacity: 0.55 }) }}
          onClick={submit}
          disabled={!email.includes("@") || isBusy}
        >
          {isBusy ? "Criando..." : "Criar admin"}
        </button>
      </div>
    </section>
  );
};

const ContasPage: React.FC = () => {
  const token = React.useMemo(() => localStorage.getItem(STORAGE_KEY), []);
  const superAdmin = React.useMemo(() => isSuperAdmin(), []);

  const [accounts, setAccounts] = React.useState<Account[]>([]);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [editionLabel, setEditionLabel] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(true);
  const [panelCreated, setPanelCreated] = React.useState<{
    email: string;
    tempPassword: string;
  } | null>(null);

  const load = React.useCallback(() => {
    if (!token) {
      window.location.href = "/admin";
      return Promise.resolve();
    }
    return fetch("/api/admin/accounts", { headers: { Authorization: `Bearer ${token}` } })
      .then(async response => {
        if (response.status === 401 || response.status === 403) {
          window.location.href = "/admin";
          return;
        }
        if (!response.ok) {
          setError("Não foi possível carregar as contas.");
          return;
        }
        const data = (await response.json()) as { accounts: Account[]; editionLabel?: string };
        setAccounts(data.accounts);
        setEditionLabel(data.editionLabel ?? "");
      })
      .catch(() => setError("Falha de conexão."))
      .finally(() => setIsLoading(false));
  }, [token]);

  React.useEffect(() => {
    load();
  }, [load]);

  /**
   * Manda o estado DESEJADO, não um "alternar". Dois cliques rápidos, ou duas
   * abas abertas, fariam um toggle terminar no oposto do que a tela mostra.
   */
  const setRole = async (account: Account, next: { isStaff: boolean; isAdmin: boolean }) => {
    // Tirar o papel cancela a inscrição gratuita: isso não pode ser um clique sem querer.
    const losesFreeSpot =
      !next.isStaff &&
      account.registration_is_staff === 1 &&
      account.registration_provider === "cortesia";
    if (
      losesFreeSpot &&
      !window.confirm(
        `${account.name || account.email} tem inscrição gratuita de staff. Tirar o papel CANCELA essa inscrição. Continuar?`
      )
    ) {
      return;
    }
    setBusyId(account.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ userId: account.id, ...next }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(
          data.error === "forbidden_not_super_admin"
            ? "Só o admin geral pode conceder papéis."
            : "Não foi possível salvar o papel."
        );
        return;
      }
      const saved = (await response.json()) as {
        isStaff: boolean;
        isAdmin: boolean;
        roleUpdatedAt: number;
        roleUpdatedBy: string;
        registrationChange?: string;
        panelAccount: { created: boolean; tempPassword?: string; reason?: string } | null;
      };

      // Marcar admin cria a conta do painel na hora. A senha temporária aparece
      // uma vez só — se sumir da tela, o caminho é "Pedidos de senha".
      if (saved.panelAccount?.created && saved.panelAccount.tempPassword) {
        setPanelCreated({
          email: account.email,
          tempPassword: saved.panelAccount.tempPassword,
        });
      }
      setAccounts(current =>
        current.map(item =>
          item.id === account.id
            ? {
                ...item,
                is_staff: saved.isStaff ? 1 : 0,
                is_admin: saved.isAdmin ? 1 : 0,
                role_updated_at: saved.roleUpdatedAt,
                role_updated_by: saved.roleUpdatedBy,
              }
            : item
        )
      );
      const change = saved.registrationChange ?? "none";
      const who = account.name || account.email;
      if (CHANGE_MESSAGE[change]) setNotice(`${who}: ${CHANGE_MESSAGE[change]}`);
      if (CHANGE_WARNING[change]) setError(`${who}: ${CHANGE_WARNING[change]}`);
      if (change !== "none") await load();
    } catch {
      setError("Falha de conexão.");
    } finally {
      setBusyId(null);
    }
  };

  const term = search.trim().toLowerCase();
  const filtered = term
    ? accounts.filter(
        a =>
          a.email.toLowerCase().includes(term) ||
          (a.name ?? "").toLowerCase().includes(term)
      )
    : accounts;

  return (
    <div style={s.page}>
      <h1 style={s.title}>Contas e papéis</h1>
      <p style={s.help}>
        Todo mundo que criou login no site. Aqui você marca quem é staff (a equipe) e quem é
        admin do evento. Todo admin é staff — marcar admin marca staff junto.
        <strong> Marcar "Admin" também cria a conta de acesso ao painel</strong>, com uma
        senha temporária mostrada na hora.
      </p>

      <div style={s.warn}>
        <strong>Staff</strong> se inscreve de graça pelo login normal, em qualquer data, sem
        ocupar vaga de peregrino. Se a pessoa já tem inscrição, ela muda junto com o papel.
        <strong> Admin</strong> vai além: cria a conta de acesso ao painel, se ainda não
        existir, e mostra a senha temporária uma única vez.
      </div>

      {!superAdmin && (
        <div style={s.error}>
          Esta tela é do admin geral. Você consegue ver a lista, mas não alterar papéis.
        </div>
      )}
      {error && <div style={s.error} role="alert">{error}</div>}
      {notice && <div style={s.created} role="status">{notice}</div>}

      {panelCreated && (
        <div style={s.created}>
          <p style={{ margin: 0 }}>
            Conta do painel criada para <strong>{panelCreated.email}</strong>. Senha
            temporária:
          </p>
          <p style={s.tempPassword}>{panelCreated.tempPassword}</p>
          <p style={{ margin: 0, fontSize: "0.8rem" }}>
            Anote agora — ela <strong>não aparece de novo</strong>. A pessoa entra em
            /admin com o e-mail e esta senha, e é obrigada a trocá-la na hora.
          </p>
        </div>
      )}

      <NewAdminSection token={token} superAdmin={superAdmin} />

      <input
        style={s.search}
        placeholder="🔍 Buscar por nome ou e-mail…"
        value={search}
        onChange={e => setSearch(e.target.value)}
      />

      {isLoading && <p style={s.empty}>Carregando…</p>}
      {!isLoading && filtered.length === 0 && (
        <p style={s.empty}>Nenhuma conta encontrada.</p>
      )}

      {filtered.map(account => (
        <div key={account.id} style={s.card}>
          <div style={s.who}>
            <p style={s.name}>
              {account.name || "(sem nome no cadastro)"}
              {account.is_admin === 1 && <span style={{ ...s.tag, ...s.tagAdmin }}>admin</span>}
              {account.is_admin === 0 && account.is_staff === 1 && (
                <span style={{ ...s.tag, ...s.tagStaff }}>staff</span>
              )}
              {!account.email_confirmed_at && (
                <span style={{ ...s.tag, ...s.tagPending }}>e-mail não confirmado</span>
              )}
            </p>
            <p style={s.email}>{account.email}</p>
            <p style={s.meta}>
              {editionLabel && `${editionLabel}: `}
              {registrationLabel(account)}
            </p>
            {account.role_updated_by && (
              <p style={s.meta}>papel definido por {account.role_updated_by}</p>
            )}
          </div>

          <div style={s.toggles}>
            {superAdmin && needsAdjust(account) && (
              <button
                type="button"
                style={s.addButton}
                disabled={busyId === account.id}
                onClick={() =>
                  setRole(account, {
                    isStaff: account.is_staff === 1,
                    isAdmin: account.is_admin === 1,
                  })
                }
              >
                Ajustar inscrição
              </button>
            )}
            <label style={s.toggle}>
              <input
                type="checkbox"
                checked={account.is_staff === 1}
                disabled={!superAdmin || busyId === account.id || account.is_admin === 1}
                onChange={e =>
                  setRole(account, { isStaff: e.target.checked, isAdmin: account.is_admin === 1 })
                }
              />
              Staff
            </label>
            <label style={s.toggle}>
              <input
                type="checkbox"
                checked={account.is_admin === 1}
                disabled={!superAdmin || busyId === account.id}
                onChange={e =>
                  setRole(account, {
                    // Tirar o admin NÃO tira o servo: quem foi admin seguiu
                    // servindo, e rebaixar as duas coisas de uma vez apagaria
                    // um fato por causa do outro.
                    isStaff: e.target.checked ? true : account.is_staff === 1,
                    isAdmin: e.target.checked,
                  })
                }
              />
              Admin
            </label>
          </div>
        </div>
      ))}
    </div>
  );
};

export default ContasPage;
