import React from "react";
import { BrowserRouter } from "react-router-dom";
import styled from "styled-components";
import Routes from "./routes";
import "./i18n";
import SkipLink from "./components/a11y/SkipLink";
import AutoAnalyticsListener from "./components/analytics/AutoAnalyticsListener";
import AceiteDosTermos from "./components/legal/AceiteDosTermos";
import ConsentModal from "./components/molecules/ConsentModal";
import { FloatingWhatsapp } from "./components/molecules/WhatsappButton/WhatsappButton";
import SeoManager from "./components/seo/SeoManager";
import AppChrome, { AppGuard, AppTopo } from "./components/app/AppChrome";
import ManifestDaRota from "./components/app/ManifestDaRota";

function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <SeoManager />
        {/* App do admin (/admin) e app dos peregrinos têm manifestos diferentes. */}
        <ManifestDaRota />
        <SkipLink />
        <AutoAnalyticsListener />
        {/* Barra de cima do app instalado; no navegador não desenha nada. */}
        <AppTopo />
        {/* No app instalado: abre no login e só entra quem tem conta. */}
        <AppGuard>
          <Routes />
        </AppGuard>
        <FloatingWhatsapp />
        <ConsentModal />
        {/* Quem entrou e ainda não aceitou os termos em vigor. */}
        <AceiteDosTermos />
        {/* Abas e ajustes do modo aplicativo; no navegador não desenha nada. */}
        <AppChrome />
      </AppShell>
    </BrowserRouter>
  );
}

const AppShell = styled.div`
  min-height: 100vh;
`;

export default App;
