import React from "react";
import { Link } from "react-router-dom";
import { theme } from "../../styles/theme";
import { MyMapChoice, fetchMyMapChoice, messageForMapError, saveMyMapChoice } from "./api";

const c = theme.colors;

/**
 * O consentimento NOVO, para aparecer com foto, nome e medalhas.
 *
 * O texto antigo (042) prometia que nome e foto não apareciam. Por isso quem
 * marcou na versão antiga continua só contado na cidade até aceitar este.
 */
export const PROFILE_CONSENT_TEXT =
  "Quero aparecer no mapa dos peregrinos com a foto do meu perfil, meu primeiro nome e último " +
  "sobrenome e minhas medalhas, no ponto da minha cidade. Sei que isso fica público: qualquer " +
  "pessoa que abrir esta página vai ver. Meu e-mail, telefone, CPF, CEP e endereço nunca " +
  "aparecem. Tenho 18 anos ou mais e posso deixar de aparecer quando quiser.";

const s: Record<string, React.CSSProperties> = {
  box: {
    margin: "0 0 16px",
    padding: "14px 16px",
    borderRadius: theme.radius.md,
    background: c.surface,
    border: `1px solid ${c.border}`,
    fontSize: 14,
    lineHeight: 1.6,
  },
  title: { margin: "0 0 6px", fontSize: 16, color: c.primary },
  label: { display: "flex", gap: 10, alignItems: "flex-start", margin: "8px 0" },
  row: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 },
  primary: {
    background: c.primary,
    color: c.surface,
    border: "none",
    borderRadius: theme.radius.md,
    padding: "10px 16px",
    fontWeight: 700,
    cursor: "pointer",
  },
  secondary: {
    background: "transparent",
    color: c.primary,
    border: `1px solid ${c.primary}`,
    borderRadius: theme.radius.md,
    padding: "10px 16px",
    cursor: "pointer",
  },
  error: { color: c.error, margin: "8px 0 0" },
  note: { color: c.muted, margin: "6px 0 0" },
};

const MapProfileConsent: React.FC<{ onChanged: () => void }> = ({ onChanged }) => {
  const [choice, setChoice] = React.useState<MyMapChoice | null>(null);
  const [aceito, setAceito] = React.useState(false);
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  React.useEffect(() => {
    let ativo = true;
    fetchMyMapChoice()
      .then(r => ativo && setChoice(r))
      .catch(() => ativo && setChoice(null));
    return () => {
      ativo = false;
    };
  }, []);

  if (!choice) return null;

  const salvar = async (showOnMap: boolean, showProfile: boolean) => {
    setSalvando(true);
    setErro(null);
    try {
      setChoice(await saveMyMapChoice(showOnMap, showProfile));
      setAceito(false);
      onChanged();
    } catch (e) {
      setErro(messageForMapError(e instanceof Error ? e.message : ""));
    } finally {
      setSalvando(false);
    }
  };

  const onde = choice.cityFound ? `${choice.city}/${choice.state}` : `outras cidades de ${choice.state}`;

  if (choice.showProfile) {
    return (
      <div style={s.box}>
        <h2 style={s.title}>Você aparece no mapa com sua foto</h2>
        <p style={{ margin: 0 }}>
          Seu nome, sua foto e suas medalhas aparecem no ponto de {onde}.
          {!choice.hasPhoto && " Como você ainda não tem foto no perfil, aparecem as suas iniciais."}
        </p>
        <div style={s.row}>
          <button type="button" style={s.secondary} disabled={salvando} onClick={() => salvar(true, false)}>
            Aparecer só na contagem
          </button>
          <button type="button" style={s.secondary} disabled={salvando} onClick={() => salvar(false, false)}>
            Sair do mapa
          </button>
        </div>
        {erro && <p style={s.error}>{erro}</p>}
      </div>
    );
  }

  if (choice.profileBlocked) {
    return (
      <div style={s.box}>
        <p style={{ margin: 0 }}>Só maiores de 18 anos aparecem com foto e nome no mapa.</p>
      </div>
    );
  }

  return (
    <div style={s.box}>
      <h2 style={s.title}>Apareça no mapa com sua foto</h2>
      {choice.showOnMap ? (
        <p style={{ margin: 0 }}>
          Hoje você entra só na contagem de {onde}, sem nome nem foto. Se quiser aparecer com foto, nome e
          medalhas, leia e marque o texto abaixo.
        </p>
      ) : (
        <p style={{ margin: 0 }}>Você ainda não está no mapa.</p>
      )}
      <label style={s.label}>
        <input type="checkbox" checked={aceito} onChange={e => setAceito(e.target.checked)} />
        <span>{PROFILE_CONSENT_TEXT}</span>
      </label>
      {!choice.hasPhoto && (
        <p style={s.note}>
          Você ainda não tem foto no perfil, então vão aparecer as suas iniciais.{" "}
          <Link to="/perfil">Pôr uma foto no perfil</Link>.
        </p>
      )}
      <div style={s.row}>
        <button type="button" style={s.primary} disabled={!aceito || salvando} onClick={() => salvar(true, true)}>
          {salvando ? "Salvando..." : "Aparecer com foto"}
        </button>
      </div>
      {erro && <p style={s.error}>{erro}</p>}
    </div>
  );
};

export default MapProfileConsent;
