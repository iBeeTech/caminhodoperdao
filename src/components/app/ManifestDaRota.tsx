import React from "react";
import { useLocation } from "react-router-dom";
import { aplicarAppDaPagina, destinoForaDoAdmin } from "../../utils/pwa/adminApp";

/**
 * Cuida do endereço próprio do admin (admin.caminhodoperdao.com.br) quando o
 * roteador troca de tela sem recarregar: mantém o manifesto do app do admin e
 * manda de volta para o site principal quem sai do /admin por um link interno.
 * A primeira carga já vem certa pelo script do public/index.html. Ver
 * utils/pwa/adminApp.
 */
const ManifestDaRota: React.FC = () => {
  const { pathname, search, hash } = useLocation();
  React.useEffect(() => {
    aplicarAppDaPagina(document, window.location.hostname);
    const destino = destinoForaDoAdmin({ ...window.location, pathname, search, hash });
    if (destino) window.location.replace(destino);
  }, [pathname, search, hash]);
  return null;
};

export default ManifestDaRota;
