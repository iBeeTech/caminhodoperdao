import React from "react";
import { peregrinoStyles } from "../peregrino.styles";

/**
 * Campo de senha com o "olhinho" para mostrar ou esconder o que foi digitado
 * (pedido de 23/12/2026). No celular é fácil errar uma letra sem ver; o botão
 * deixa a pessoa conferir antes de mandar.
 *
 * O botão é `type="button"` para não enviar o formulário, e diz em
 * `aria-label` o que vai fazer ("Mostrar senha" / "Ocultar senha").
 */

const s = peregrinoStyles;

const wrapper: React.CSSProperties = { position: "relative" };

const toggle: React.CSSProperties = {
  position: "absolute",
  top: 0,
  right: 0,
  height: "100%",
  width: 44,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  border: "none",
  background: "transparent",
  cursor: "pointer",
  color: "#64748b",
  padding: 0,
};

const EyeIcon: React.FC<{ off: boolean }> = ({ off }) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {off && <line x1="3" y1="3" x2="21" y2="21" />}
  </svg>
);

interface PasswordFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
}

const PasswordField: React.FC<PasswordFieldProps> = ({
  id,
  value,
  onChange,
  autoComplete,
  placeholder,
  invalid,
  describedBy,
}) => {
  const [visible, setVisible] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  // Ao enviar o formulário a senha volta a ficar escondida: um campo `text`
  // na hora do envio pode ir para o histórico de preenchimento do navegador
  // (celular compartilhado) em vez do gerenciador de senhas.
  React.useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const hide = () => setVisible(false);
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, []);

  return (
    <div style={wrapper}>
      <input
        ref={inputRef}
        id={id}
        style={{ ...s.input, paddingRight: 44 }}
        type={visible ? "text" : "password"}
        value={value}
        onChange={e => onChange(e.target.value)}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      />
      <button
        type="button"
        style={toggle}
        onClick={() => setVisible(v => !v)}
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        aria-controls={id}
        aria-pressed={visible}
      >
        <EyeIcon off={visible} />
      </button>
    </div>
  );
};

export default PasswordField;
