import React from "react";

/**
 * Dado de saúde é "sensível" na LGPD (art. 11): a autorização precisa ser
 * específica e em destaque, junto do campo. Preencher é opcional.
 */
const AvisoSaude: React.FC<{ deOutraPessoa?: boolean }> = ({ deOutraPessoa = false }) => (
  <p
    style={{
      margin: "0 0 10px",
      padding: "10px 12px",
      borderRadius: 8,
      background: "#eff6ff",
      border: "1px solid #bfdbfe",
      color: "#1e3a8a",
      fontSize: 13,
      lineHeight: 1.5,
    }}
  >
    <strong>Dados de saúde são opcionais.</strong> Ao preencher,{" "}
    {deOutraPessoa
      ? "você confirma que a pessoa (ou o responsável por ela) autoriza"
      : "você autoriza"}{" "}
    a organização a usar estes dados só para cuidar{" "}
    {deOutraPessoa ? "dela" : "de você"} na caminhada. Dá para apagar quando quiser.
  </p>
);

export default AvisoSaude;
