import React from "react";
import { Header } from "../../components";
import FaqList from "../../components/molecules/Faq/FaqList";
import WhatsappButton from "../../components/molecules/WhatsappButton/WhatsappButton";
import { Ajuda, Conteudo, Tela } from "../Informacoes/Informacoes.styles";

/**
 * "Perguntas frequentes" do app: as mesmas da home, numa tela própria para não
 * encher a aba Informações (pedido de 29/12/2026).
 */
const Perguntas: React.FC = () => (
  <Tela>
    {/* No app instalado não desenha nada (a barra do app fica em cima). */}
    <Header />
    <Conteudo id="main-content">
      <FaqList />
      <Ajuda>
        <WhatsappButton origin="informacoes" />
      </Ajuda>
    </Conteudo>
  </Tela>
);

export default Perguntas;
