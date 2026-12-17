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
 * O texto de baixo diz o que vai a público (só a cidade, sem nome; ou, para
 * quem aceitou em /peregrinos, foto, nome e medalhas), porque é isso que torna
 * o "ligar" um consentimento informado. Desligar aqui tira as duas coisas.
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
  // Primeira abertura, ainda sem saber o valor: nem ligado nem desligado.
  trackUnknown: { opacity: 0.35 },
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

interface Props {
  /** A sessão expirou ao GRAVAR (a pessoa clicou): o menu manda para /entrar. */
  onSessionExpired: () => void;
  /** Avisa o menu que há gravação em andamento, para ele não fechar no meio. */
  onBusyChange?: (busy: boolean) => void;
}

/**
 * Último valor visto, para reabrir o menu já com o interruptor na posição
 * certa (o menu desmonta ao fechar). Sem isto, quem está no mapa via o
 * interruptor DESLIGADO por um instante a cada abertura.
 */
let ultimoConsentimento: MapConsent | null = null;

/** Só para testes: esquece o último valor visto. */
export function esquecerUltimoConsentimento(): void {
  ultimoConsentimento = null;
}

/** Gravação travada (sinal ruim) não pode prender o menu aberto para sempre. */
const LIMITE_MENU_PRESO_MS = 10000;

const MapaSwitch: React.FC<Props> = ({ onSessionExpired, onBusyChange }) => {
  const [consent, setConsentState] = React.useState<MapConsent | null>(ultimoConsentimento);
  const setConsent = React.useCallback((value: MapConsent) => {
    ultimoConsentimento = value;
    setConsentState(value);
  }, []);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const activeRef = React.useRef(true);

  const load = React.useCallback(() => {
    setIsLoading(true);
    setError(null);
    fetchMapConsent()
      .then(data => {
        if (activeRef.current) setConsent(data);
      })
      .catch(e => {
        // Sessão expirada: o request() já apaga o token e o cabeçalho volta a
        // mostrar "Entrar" sozinho. Aqui não se redireciona ninguém: a pessoa
        // só abriu o menu.
        if (!activeRef.current || e instanceof SessionExpiredError) return;
        setError("Não deu para carregar agora. Toque para tentar de novo.");
      })
      .finally(() => {
        if (activeRef.current) setIsLoading(false);
      });
  }, [setConsent]);

  React.useEffect(() => {
    activeRef.current = true;
    load();
    return () => {
      activeRef.current = false;
    };
  }, [load]);

  const onBusyRef = React.useRef(onBusyChange);
  onBusyRef.current = onBusyChange;
  React.useEffect(() => {
    onBusyRef.current?.(isSaving);
    if (!isSaving) return undefined;
    const t = setTimeout(() => onBusyRef.current?.(false), LIMITE_MENU_PRESO_MS);
    return () => clearTimeout(t);
  }, [isSaving]);
  // Se o menu desmontar no meio (não deveria, ver onBusyChange), não deixa o
  // menu preso achando que ainda está gravando.
  React.useEffect(() => () => onBusyRef.current?.(false), []);

  const isOn = consent?.showOnMap ?? false;
  // Sem consentimento carregado mas com erro, o toque é o "tentar de novo":
  // não pode ser anunciado como desabilitado.
  const isDisabled = isLoading || isSaving;

  const handleClick = async () => {
    if (isLoading || isSaving) return;
    if (!consent) {
      load();
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const saved = await saveMapConsent(!isOn);
      if (activeRef.current) setConsent(saved);
    } catch (e) {
      if (e instanceof SessionExpiredError) {
        onSessionExpired();
        return;
      }
      if (activeRef.current) setError(messageForError(e));
    } finally {
      if (activeRef.current) setIsSaving(false);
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
      aria-checked={consent ? isOn : "mixed"}
      aria-disabled={isDisabled}
      aria-label="Minha cidade no mapa"
      aria-describedby={error ? "mapa-switch-dica mapa-switch-erro" : "mapa-switch-dica"}
      style={{ ...s.item, ...(isSaving || isLoading ? s.itemBusy : {}) }}
      onClick={handleClick}
    >
      <span style={s.label}>
        Minha cidade no mapa
        <span id="mapa-switch-dica" style={s.hint}>
          {isOn && consent?.showProfile
            ? "Mapa público de peregrinos: com sua foto, nome e medalhas."
            : "Mapa público de peregrinos: só a cidade, sem seu nome."}
          {ondeAparece && <> {ondeAparece}</>}
        </span>
        {error && (
          <span id="mapa-switch-erro" style={s.error} role="alert">
            {error}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        style={{ ...s.track, ...(isOn ? s.trackOn : {}), ...(!consent ? s.trackUnknown : {}) }}
      >
        <span style={{ ...s.thumb, ...(isOn ? s.thumbOn : {}) }} />
      </span>
    </button>
  );
};

export default MapaSwitch;
