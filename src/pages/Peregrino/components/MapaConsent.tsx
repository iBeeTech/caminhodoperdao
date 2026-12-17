import React from "react";
import { Link } from "react-router-dom";
import { theme } from "../../../styles/theme";
import { MapConsent, SessionExpiredError, fetchMapConsent, messageForError, saveMapConsent } from "../api";

/**
 * "Quero aparecer no mapa de peregrinos" (bloco 6 do Planning.md).
 *
 * Consentimento específico: a caixa nasce DESMARCADA, explica exatamente o que
 * vai a público (a cidade, sem nome) e grava na hora, sem depender do botão
 * "Salvar" do cadastro. Desmarcar tira a pessoa do mapa na próxima atualização.
 */

const c = theme.colors;

const s: Record<string, React.CSSProperties> = {
  box: {
    marginTop: 16,
    padding: "14px 16px",
    borderRadius: theme.radius.md,
    border: `1px solid ${c.border}`,
    background: c.surface,
    fontSize: 14,
    lineHeight: 1.6,
  },
  title: { margin: "0 0 6px", fontWeight: 700, color: c.primary },
  check: { display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer" },
  small: { margin: "6px 0 0", fontSize: 12.5, color: c.muted },
  error: { margin: "6px 0 0", color: c.error, fontSize: 13 },
};

const MapaConsent: React.FC<{ onSessionExpired: () => void }> = ({ onSessionExpired }) => {
  const [consent, setConsent] = React.useState<MapConsent | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Em ref para o efeito rodar uma vez só: a tela pai passa uma função nova a
  // cada render, e com ela nas dependências o consentimento seria rebuscado
  // sempre que qualquer campo do perfil mudasse.
  const onExpiredRef = React.useRef(onSessionExpired);
  onExpiredRef.current = onSessionExpired;

  React.useEffect(() => {
    let active = true;
    fetchMapConsent()
      .then(data => active && setConsent(data))
      .catch(e => {
        if (e instanceof SessionExpiredError) onExpiredRef.current();
      });
    return () => {
      active = false;
    };
  }, []);

  if (!consent) return null;

  const toggle = async (value: boolean) => {
    setIsSaving(true);
    setError(null);
    try {
      setConsent(await saveMapConsent(value));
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

  const ondeAparece = consent.state
    ? consent.cityFound
      ? `${consent.city}/${consent.state}`
      : `"outras cidades" de ${consent.state} (não achamos "${consent.city}" na lista do IBGE; confira a cidade no cadastro)`
    : null;

  return (
    <section id="mapa" style={s.box} aria-label="Mapa de peregrinos">
      <p style={s.title}>Mapa de peregrinos</p>
      <label style={s.check}>
        <input
          type="checkbox"
          checked={consent.showOnMap}
          disabled={isSaving}
          onChange={e => toggle(e.target.checked)}
        />
        <span>
          Quero que minha cidade conte no <Link to="/peregrinos">mapa de peregrinos</Link>, que é público.
        </span>
      </label>
      <p style={s.small}>
        O mapa mostra só quantas pessoas são de cada cidade. Seu nome, foto, e-mail e endereço não aparecem.
        {ondeAparece && <> Você entra como {ondeAparece}.</>} Você pode desmarcar quando quiser.
      </p>
      {error && <p style={s.error}>{error}</p>}
    </section>
  );
};

export default MapaConsent;
