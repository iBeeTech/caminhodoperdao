import React from "react";
import { theme } from "../../../styles/theme";
import {
  MapConsent,
  SessionExpiredError,
  fetchMapConsent,
  messageForError,
  saveMapConsent,
} from "../../../pages/Peregrino/api";

/**
 * Interruptor "Minha cidade no mapa", dentro do menu da foto.
 *
 * Substitui o bloco "Mapa de peregrinos" que ficava no fim do perfil: é uma
 * escolha de liga/desliga que a pessoa muda a qualquer momento, e o menu da
 * conta é onde ela procura isso. Mesma API (`/api/me/mapa`) e mesmo
 * consentimento de antes: nasce desligado e grava na hora.
 *
 * O texto de baixo continua dizendo o que vai a público (só a cidade, sem
 * nome), porque é isso que torna o "ligar" um consentimento informado.
 *
 * `role="menuitemcheckbox"` (e não `switch`): o interruptor mora dentro de um
 * `role="menu"`, e menu só aceita itens de menu. Leitores de tela anunciam
 * "marcado / não marcado" do mesmo jeito; Enter e Espaço ligam e desligam,
 * porque é um `<button>`.
 */

const c = theme.colors;

const s: Record<string, React.CSSProperties> = {
  item: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    width: "100%",
    textAlign: "left",
    padding: "0.7rem 0.9rem",
    color: c.text,
    background: "none",
    border: "none",
    borderTop: `1px solid ${c.border}`,
    cursor: "pointer",
    fontFamily: "inherit",
    fontWeight: 600,
    fontSize: "0.92rem",
  },
  itemBusy: { cursor: "progress" },
  label: { display: "block", minWidth: 0 },
  hint: {
    display: "block",
    fontWeight: 400,
    fontSize: "0.76rem",
    color: c.muted,
    marginTop: 2,
  },
  error: { display: "block", fontWeight: 400, fontSize: "0.76rem", color: c.error, marginTop: 2 },
  track: {
    position: "relative",
    flexShrink: 0,
    width: 36,
    height: 20,
    borderRadius: 999,
    background: "#cbd5e1",
    transition: "background 0.2s ease",
  },
  trackOn: { background: c.success },
  thumb: {
    position: "absolute",
    top: 2,
    left: 2,
    width: 16,
    height: 16,
    borderRadius: "50%",
    background: "#fff",
    boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
    transition: "transform 0.2s ease",
  },
  thumbOn: { transform: "translateX(16px)" },
};

const MapaSwitch: React.FC<{ onSessionExpired: () => void }> = ({ onSessionExpired }) => {
  const [consent, setConsent] = React.useState<MapConsent | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Em ref para o efeito rodar uma vez por abertura do menu, mesmo que o pai
  // passe uma função nova a cada render.
  const onExpiredRef = React.useRef(onSessionExpired);
  onExpiredRef.current = onSessionExpired;

  React.useEffect(() => {
    let active = true;
    fetchMapConsent()
      .then(data => {
        if (active) setConsent(data);
      })
      .catch(e => {
        if (!active) return;
        if (e instanceof SessionExpiredError) {
          onExpiredRef.current();
          return;
        }
        setError("Não deu para carregar agora.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isOn = consent?.showOnMap ?? false;
  const isDisabled = isLoading || isSaving || !consent;

  const toggle = async () => {
    if (isDisabled) return;
    setIsSaving(true);
    setError(null);
    try {
      setConsent(await saveMapConsent(!isOn));
    } catch (e) {
      if (e instanceof SessionExpiredError) {
        onSessionExpired();
        return;
      }
      setError(messageForError(e));
    } finally {
      setIsSaving(false);
    }
  };

  const ondeAparece =
    consent && isOn && consent.state
      ? consent.cityFound
        ? `Conta em ${consent.city}/${consent.state}.`
        : `Conta em "outras cidades" de ${consent.state}; confira a cidade no perfil.`
      : null;

  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={isOn}
      aria-disabled={isDisabled}
      aria-describedby="mapa-switch-dica"
      style={{ ...s.item, ...(isSaving || isLoading ? s.itemBusy : {}) }}
      onClick={toggle}
    >
      <span style={s.label}>
        Minha cidade no mapa
        <span id="mapa-switch-dica" style={s.hint}>
          Mapa público de peregrinos: só a cidade, sem seu nome.
          {ondeAparece && <> {ondeAparece}</>}
        </span>
        {error && (
          <span style={s.error} role="alert">
            {error}
          </span>
        )}
      </span>
      <span aria-hidden="true" style={{ ...s.track, ...(isOn ? s.trackOn : {}) }}>
        <span style={{ ...s.thumb, ...(isOn ? s.thumbOn : {}) }} />
      </span>
    </button>
  );
};

export default MapaSwitch;
