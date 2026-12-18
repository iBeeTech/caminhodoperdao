import React from "react";
import { useLocation } from "react-router-dom";
import { aplicarAppDaRota } from "../../utils/pwa/adminApp";

/**
 * Mantém o manifesto (e o ícone do iPhone) de acordo com a tela aberta: app do
 * admin em /admin, app dos peregrinos no resto. A primeira carga já vem certa
 * pelo script do public/index.html; este componente cuida das trocas de tela
 * sem recarregar. Ver utils/pwa/adminApp.
 */
const ManifestDaRota: React.FC = () => {
  const { pathname } = useLocation();
  React.useEffect(() => {
    aplicarAppDaRota(document, pathname);
  }, [pathname]);
  return null;
};

export default ManifestDaRota;
