import React from "react";
import { Header } from "../../components";
import { IconSeta } from "../../components/app/AppIcons";
import { Bloco, Conteudo, Dica, Linha, Lista, Tela, Texto } from "../Informacoes/Informacoes.styles";

/**
 * Aba "Memórias" do app: três escolhas e nenhuma aberta de saída (pedido de
 * 29/12/2026).
 */
const ESCOLHAS = [
  { href: "/depoimentos", nome: "Depoimentos", dica: "O que os peregrinos escreveram" },
  { href: "/testemunhos", nome: "Testemunhos", dica: "Graças e milagres contados em áudio" },
  { href: "/medalhas", nome: "Medalhas e temas", dica: "As medalhas e o tema de cada ano" },
];

const Memorias: React.FC = () => (
  <Tela>
    {/* No app instalado não desenha nada (a barra do app fica em cima). */}
    <Header />
    <Conteudo id="main-content">
      <Bloco>
        <Lista>
          {ESCOLHAS.map(({ href, nome, dica }) => (
            <Linha key={href} href={href} style={{ minHeight: 84, fontSize: "1.1rem" }}>
              <Texto>
                {nome}
                <Dica>{dica}</Dica>
              </Texto>
              <IconSeta />
            </Linha>
          ))}
        </Lista>
      </Bloco>
    </Conteudo>
  </Tela>
);

export default Memorias;
