import React from "react";
import styled from "styled-components";
import { Header } from "../../components";
import { TELA_CHEIA } from "../../components/app/AppChrome";
import { IconSeta } from "../../components/app/AppIcons";
import { identificacao } from "../../data/organizacao";
import { theme } from "../../styles/theme";
import { useUserSession } from "../../utils/auth/useUserSession";
import { getAdminToken } from "../../utils/auth/adminSession";
import { sairDaConta } from "../../utils/auth/sairDaConta";
import { whatsappLink } from "../../utils/whatsapp";
import { useAppMode } from "../../utils/pwa/appMode";

/**
 * Aba "Mais" do app: conta, contato, documentos e ações, em lista, como a
 * tela de ajustes de um app. O resto tem aba própria.
 *
 * Só leva para telas que já existem; não edita nada. Também abre no navegador
 * (/mais), mas ninguém chega aqui por lá: o menu do site não aponta para ela.
 */

interface Item {
  label: string;
  hint?: string;
  href: string;
  externo?: boolean;
}

interface GrupoDeItens {
  titulo: string;
  itens: Item[];
}

const Mais: React.FC = () => {
  const { isLoggedIn, email } = useUserSession();
  const temAdmin = !!getAdminToken();
  const appMode = useAppMode();

  const grupos: GrupoDeItens[] = [
    // No navegador não há abas: as telas delas entram como itens.
    ...(appMode
      ? []
      : [
          {
            titulo: "A caminhada",
            itens: [
              { label: "Informações", hint: "As caminhadas do ano", href: "/informacoes" },
              { label: "Peregrinos", hint: "Mapa dos peregrinos e loja", href: "/peregrinos" },
              { label: "Memórias", hint: "Depoimentos, testemunhos e medalhas", href: "/memorias" },
            ],
          },
        ]),
    {
      titulo: "Fale com a organização",
      itens: [
        { label: "Perguntas frequentes", hint: "Inscrição, pagamento, credenciamento e loja", href: "/perguntas" },
        { label: "WhatsApp", hint: "Atendimento da organização", href: whatsappLink(), externo: true },
        { label: "E-mail", hint: "caminhadadoperdaoassis@gmail.com", href: "mailto:caminhadadoperdaoassis@gmail.com", externo: true },
        { label: "Telefone", hint: "(16) 3017-0571", href: "tel:+551630170571", externo: true },
        { label: "Instagram", href: "https://www.instagram.com/caminhadadoperdaodeassis/", externo: true },
        { label: "Facebook", hint: "Mosteiro de Claraval", href: "https://www.facebook.com/MosteirodeClaraval", externo: true },
      ],
    },
    {
      titulo: "Documentos",
      itens: [
        { label: "Termos de Uso", href: "/termos" },
        { label: "Política de Privacidade", hint: "Seus dados, seus direitos e cookies", href: "/privacidade" },
        { label: "Termo de responsabilidade", hint: "Riscos e cuidados na caminhada", href: "/responsabilityTerms" },
      ],
    },
  ];

  return (
    <Tela>
      {/* No app instalado não desenha nada (a barra do app fica em cima). */}
      <Header />
      <Conteudo id="main-content">
        <Bloco>
          <TituloGrupo>Minha conta</TituloGrupo>
          <Lista>
            {isLoggedIn ? (
              <>
                <Linha href="/perfil">
                  <Texto>
                    Perfil
                    <Dica>{email}</Dica>
                  </Texto>
                  <IconSeta />
                </Linha>
              </>
            ) : (
              <Linha href="/entrar">
                <Texto>
                  Entrar ou criar conta
                  <Dica>Para se inscrever e ver o seu QR</Dica>
                </Texto>
                <IconSeta />
              </Linha>
            )}
            {temAdmin && (
              <Linha href="/admin">
                <Texto>
                  Painel da organização
                  <Dica>Área de administração</Dica>
                </Texto>
                <IconSeta />
              </Linha>
            )}
          </Lista>
        </Bloco>

        {grupos.map(grupo => (
          <Bloco key={grupo.titulo}>
            <TituloGrupo>{grupo.titulo}</TituloGrupo>
            <Lista>
              {grupo.itens.map(item => (
                <Linha
                  key={item.label}
                  href={item.href}
                  {...(item.externo && /^(https?:|\/api\/whatsapp)/.test(item.href)
                    ? { target: "_blank", rel: "noreferrer noopener" }
                    : {})}
                >
                  <Texto>
                    {item.label}
                    {item.hint && <Dica>{item.hint}</Dica>}
                  </Texto>
                  <IconSeta />
                </Linha>
              ))}
            </Lista>
          </Bloco>
        ))}

        <Bloco>
          <Lista>
            {/* O app instalado não tem botão de recarregar. Serve para pegar
                uma versão nova do site ou sair de uma tela travada. */}
            <Acao type="button" onClick={() => window.location.reload()}>
              Recarregar o app
            </Acao>
            {isLoggedIn && (
              <Acao type="button" $perigo onClick={() => sairDaConta()}>
                Sair da conta
              </Acao>
            )}
          </Lista>
        </Bloco>

        <Rodape>
          Caminho do Perdão · Mosteiro de Claraval
          {identificacao() && (
            <>
              <br />
              {identificacao()}
            </>
          )}
        </Rodape>
      </Conteudo>
    </Tela>
  );
};

const c = theme.colors;

const Tela = styled.div`
  /* Só o espaço entre as barras do app: lista curta não rola à toa. */
  min-height: ${TELA_CHEIA};
  background: #f2f3f7;
`;

const Conteudo = styled.main`
  max-width: 560px;
  margin: 0 auto;
  padding: 16px 16px 24px;
`;

const Bloco = styled.section`
  margin-bottom: 22px;
`;

const TituloGrupo = styled.h2`
  margin: 0 0 8px 6px;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${c.muted};
`;

const Lista = styled.div`
  background: #fff;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
`;

const Linha = styled.a`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 52px;
  padding: 10px 14px 10px 16px;
  color: ${c.text};
  text-decoration: none;
  font-weight: 600;

  & + & {
    border-top: 1px solid #eceef3;
  }

  > svg {
    flex-shrink: 0;
    color: #9ca3af;
  }

  &:active {
    background: #f3f4f6;
  }
`;

const Texto = styled.span`
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
`;

const Dica = styled.span`
  margin-top: 2px;
  font-size: 0.8rem;
  font-weight: 400;
  color: ${c.muted};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Acao = styled.button<{ $perigo?: boolean }>`
  display: block;
  width: 100%;
  min-height: 52px;
  border: none;
  background: #fff;
  color: ${({ $perigo }) => ($perigo ? c.error : c.primary)};
  font-weight: 700;
  cursor: pointer;

  & + & {
    border-top: 1px solid #eceef3;
  }

  &:active {
    background: ${({ $perigo }) => ($perigo ? "#fef2f2" : "#f3f4f6")};
  }
`;

const Rodape = styled.p`
  margin: 8px 0 0;
  text-align: center;
  font-size: 0.8rem;
  color: #9ca3af;
`;

export default Mais;
