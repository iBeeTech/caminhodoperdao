import React from "react";
import { Link } from "react-router-dom";
import { Header } from "../../components";
import { theme } from "../../styles/theme";

/**
 * `/staff` foi o cadastro separado da equipe até 28/12/2026. Hoje a equipe usa
 * o login normal e o admin marca a conta como staff em /admin/contas. A página
 * continua só para quem tem o link antigo guardado saber para onde ir.
 */

const c = theme.colors;

const styles: Record<string, React.CSSProperties> = {
  main: { maxWidth: 560, margin: "0 auto", padding: "48px 20px" },
  title: { color: c.primary, fontSize: "1.7rem", margin: "0 0 12px" },
  text: { color: c.muted, lineHeight: 1.65, margin: "0 0 8px" },
  steps: { color: c.text, lineHeight: 1.8, paddingLeft: 20, margin: "0 0 24px" },
  actions: { display: "flex", gap: 12, flexWrap: "wrap" },
  primary: {
    padding: "0.75rem 1.3rem",
    borderRadius: 999,
    background: c.primary,
    color: "#fff",
    fontWeight: 700,
    textDecoration: "none",
  },
  secondary: {
    padding: "0.75rem 1.3rem",
    borderRadius: 999,
    border: `1px solid ${c.border}`,
    color: c.primary,
    fontWeight: 700,
    textDecoration: "none",
  },
};

const Staff: React.FC = () => (
  <>
    <Header />
    <main style={styles.main}>
      <h1 style={styles.title}>A equipe agora usa o login do site</h1>
      <p style={styles.text}>Não existe mais um cadastro separado para a equipe. É assim:</p>
      <ol style={styles.steps}>
        <li>Crie sua conta (ou entre, se já tiver).</li>
        <li>Avise a organização, que marca a sua conta como staff.</li>
        <li>Faça sua inscrição em Meu Caminho. Para a equipe ela é gratuita.</li>
      </ol>
      <div style={styles.actions}>
        <Link to="/entrar?cadastro=1" style={styles.primary}>
          Criar conta
        </Link>
        <Link to="/entrar" style={styles.secondary}>
          Já tenho conta
        </Link>
      </div>
    </main>
  </>
);

export default Staff;
