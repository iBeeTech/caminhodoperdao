import React from "react";
import { perfilStyles as s } from "../Perfil/perfil.styles";
import { SessionExpiredError, changePassword, messageForError } from "../api";

/**
 * "Trocar senha", no `/perfil` (17/12/2026).
 *
 * Pede a senha atual: a sessão dura 30 dias e um celular emprestado com a
 * conta aberta não pode virar troca de senha. Quem não lembra a atual usa
 * "Esqueci minha senha" na tela de entrada.
 */

const MIN_PASSWORD_LENGTH = 8;

const TrocarSenha: React.FC<{ onSessionExpired: () => void }> = ({ onSessionExpired }) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [isBusy, setIsBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const canSave = currentPassword.length > 0 && newPassword.length >= MIN_PASSWORD_LENGTH;

  const save = async () => {
    setIsBusy(true);
    setError(null);
    setSaved(false);
    try {
      await changePassword({ currentPassword, newPassword });
      setSaved(true);
      setCurrentPassword("");
      setNewPassword("");
    } catch (saveError) {
      if (saveError instanceof SessionExpiredError) {
        onSessionExpired();
        return;
      }
      setError(messageForError(saveError));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section style={s.card}>
      <button
        type="button"
        style={s.disclosure}
        onClick={() => setIsOpen(open => !open)}
        aria-expanded={isOpen}
      >
        <span>
          <span style={{ ...s.cardTitle, display: "block" }}>Trocar senha</span>
          <span style={{ ...s.cardHelp, display: "block", margin: 0 }}>
            Esqueceu a senha atual? Saia da conta e use “Esqueci minha senha” na entrada.
          </span>
        </span>
        <span style={s.disclosureIcon}>{isOpen ? "fechar ▴" : "trocar ▾"}</span>
      </button>

      {isOpen && (
        <form
          style={{ marginTop: 18 }}
          onSubmit={event => {
            event.preventDefault();
            if (canSave && !isBusy) save();
          }}
        >
          {error && <div style={s.error}>{error}</div>}
          <div style={s.grid}>
            <div style={s.field}>
              <label style={s.label} htmlFor="pw-current">
                Senha atual
              </label>
              <input
                id="pw-current"
                style={s.input}
                type="password"
                value={currentPassword}
                onChange={event => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
              />
            </div>
            <div style={s.field}>
              <label style={s.label} htmlFor="pw-new">
                Senha nova
              </label>
              <input
                id="pw-new"
                style={s.input}
                type="password"
                value={newPassword}
                onChange={event => setNewPassword(event.target.value)}
                autoComplete="new-password"
                placeholder={`Pelo menos ${MIN_PASSWORD_LENGTH} caracteres`}
              />
            </div>
          </div>
          {saved && <div style={s.ok}>Senha trocada.</div>}
          <button
            type="submit"
            style={{ ...s.primaryButton, ...(canSave && !isBusy ? {} : s.buttonOff) }}
            disabled={!canSave || isBusy}
          >
            {isBusy ? "Salvando..." : "Salvar senha nova"}
          </button>
        </form>
      )}
    </section>
  );
};

export default TrocarSenha;
