import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Landing, Gallery, GalleryAlbum, ErrorPage, AdminPainel, AdminPlanilhas, AdminEstorno, AdminInscritos, AdminCredenciamento, AdminLeitorCredenciamento, AdminListaEspera, AdminAcolhimento, AdminSistema, AdminCaminhadas, AdminPernoiteExtra, Staff, ResponsabilityTerms, Depoimentos, Testemunhos, AdminTestemunhos, Convite, AdminConvites, AdminConvidarGrupo, AdminInfoMosteiro, AdminPassarCpf, AdminPedidosSenha, AdminInscricaoManual, AdminCortesias, AdminContas, AdminPedidosFotos, PeregrinoEntrar, PeregrinoPerfil, PeregrinoMeuQr, PeregrinoDashboard, PeregrinoMedalhas, UploadFotos, PedidoDeFotos, Loja, Peregrinos, AdminLoja, Instalar, Mais, Informacoes, Perguntas, Memorias, Termos, Privacidade } from "./pages";
import AdminLayout from "./pages/Admin/AdminLayout";

const AppRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/gallery" element={<Gallery />} />
      {/* Antes de /gallery/:year: "pedido" também casaria com :year, e a tela do
          álbum tentaria abrir o ano "pedido". */}
      <Route path="/gallery/pedido" element={<PedidoDeFotos />} />
      <Route path="/gallery/:year" element={<GalleryAlbum />} />
      <Route element={<AdminLayout />}>
        <Route path="/admin" element={<AdminPainel />} />
        <Route path="/admin/planilhas" element={<AdminPlanilhas />} />
        <Route path="/admin/estorno" element={<AdminEstorno />} />
        <Route path="/admin/inscritos" element={<AdminInscritos />} />
        <Route path="/admin/credenciamento" element={<AdminCredenciamento />} />
        <Route path="/admin/credenciamento/qr" element={<AdminLeitorCredenciamento />} />
        <Route path="/admin/lista-espera" element={<AdminListaEspera />} />
        <Route path="/admin/acolhimento" element={<AdminAcolhimento />} />
        <Route path="/admin/sistema" element={<AdminSistema />} />
        <Route path="/admin/caminhadas" element={<AdminCaminhadas />} />
        <Route path="/admin/pernoiteExtra" element={<AdminPernoiteExtra />} />
        <Route path="/admin/convites" element={<AdminConvites />} />
        <Route path="/admin/convidar-grupo" element={<AdminConvidarGrupo />} />
        <Route path="/admin/info-mosteiro" element={<AdminInfoMosteiro />} />
        <Route path="/admin/testemunhos" element={<AdminTestemunhos />} />
        <Route path="/admin/passar-cpf" element={<AdminPassarCpf />} />
        <Route path="/admin/pedidos-senha" element={<AdminPedidosSenha />} />
        <Route path="/admin/inscricao-manual" element={<AdminInscricaoManual />} />
        <Route path="/admin/cortesias" element={<AdminCortesias />} />
        <Route path="/admin/contas" element={<AdminContas />} />
        <Route path="/admin/pedidos-fotos" element={<AdminPedidosFotos />} />
        <Route path="/admin/loja" element={<AdminLoja />} />
      </Route>
      <Route path="/entrar" element={<PeregrinoEntrar />} />
      <Route path="/dashboard" element={<PeregrinoDashboard />} />
      <Route path="/perfil" element={<PeregrinoPerfil />} />
      <Route path="/meu-qr" element={<PeregrinoMeuQr />} />
      <Route path="/medalhas" element={<PeregrinoMedalhas />} />
      <Route path="/loja" element={<Loja />} />
      <Route path="/peregrinos" element={<Peregrinos />} />
      {/* Link que a organização manda no WhatsApp para instalar o site como app. */}
      <Route path="/instalar" element={<Instalar />} />
      {/* Aba "Mais" do app instalado (o resto do menu e o contato). */}
      <Route path="/mais" element={<Mais />} />
      {/* Aba "Informações" do app instalado (as caminhadas e o Caminho). */}
      <Route path="/informacoes" element={<Informacoes />} />
      <Route path="/perguntas" element={<Perguntas />} />
      <Route path="/memorias" element={<Memorias />} />
      <Route path="/termos" element={<Termos />} />
      <Route path="/privacidade" element={<Privacidade />} />
      {/* Link com segredo e prazo, entregue ao fotógrafo. Fora do /admin de
          propósito: quem envia as fotos não tem conta no painel. */}
      <Route path="/upload-fotos" element={<UploadFotos />} />
      <Route path="/convite" element={<Convite />} />
      <Route path="/staff" element={<Staff />} />
      <Route path="/depoimentos" element={<Depoimentos />} />
      <Route path="/testemunhos" element={<Testemunhos />} />
      <Route path="/responsabilityTerms" element={<ResponsabilityTerms />} />
      <Route path="/error" element={<ErrorPage />} />
      <Route path="*" element={<Navigate to="/error" replace />} />
    </Routes>
  );
};

export default AppRoutes;
