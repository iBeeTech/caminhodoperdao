import React from "react";
import styled from "styled-components";
import { Header } from "../../components";
import { APP_CROMO } from "../../components/app/AppChrome";
import { IconSeta } from "../../components/app/AppIcons";
import { theme } from "../../styles/theme";
import { useUserSession } from "../../utils/auth/useUserSession";
import { getAdminToken } from "../../utils/auth/adminSession";
import { sairDaConta } from "../../utils/auth/sairDaConta";
import { getNextWhatsappUrl } from "../../utils/whatsapp";

/**
 * Aba "Mais" do app: tudo o que no site fica no menu do topo e no rodapé,
 * organizado em lista, como a tela de ajustes de um app.
 *
 * Só leva para telas que já existem; não edita nada. Também abre no navegador
 * (/mais), mas ninguém chega aqui por lá: o menu do site não aponta para ela.
 */

/**
 * WhatsApp só no toque: /api/whatsapp/next anda o rodízio de atendentes a cada
 * chamada, e buscar ao abrir a aba gastaria a vez de alguém sem ninguém
 * escrever. A janela abre NA HORA do toque (no iPhone, abrir depois de esperar
 * a rede é bloqueado como pop-up) e recebe o endereço quando ele chega.
 */
async function abrirWhatsapp(): Promise<void> {
  const janela = window.open("about:blank", "_blank");
  const url = await getNextWhatsappUrl();
  if (janela && !janela.closed) janela.location.href = url;
  else window.location.href = url;
}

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

  const grupos: GrupoDeItens[] = [
    {
      titulo: "A caminhada",
      itens: [
        { label: "Cronograma", hint: "Horários e paradas do dia da caminhada", href: "/#schedule" },
        { label: "O que é o Caminho do Perdão", href: "/#about" },
        { label: "Termo de responsabilidade", href: "/responsabilityTerms" },
      ],
    },
    {
      titulo: "Memórias",
      itens: [
        { label: "Depoimentos", hint: "O que os peregrinos escreveram", href: "/depoimentos" },
        { label: "Testemunhos", hint: "Graças e milagres contados em áudio", href: "/testemunhos" },
        { label: "Medalhas e temas", hint: "As medalhas e o tema de cada ano", href: "/medalhas" },
      ],
    },
    {
      titulo: "Peregrinos",
      itens: [
        { label: "Mapa dos peregrinos", hint: "De quais cidades vêm os peregrinos", href: "/peregrinos" },
        { label: "Loja", hint: "Produtos com retirada no dia da caminhada", href: "/loja" },
      ],
    },
    {
      titulo: "Fale com a organização",
      itens: [
        { label: "WhatsApp", hint: "Atendimento da organização", href: "#whatsapp", externo: true },
        { label: "E-mail", hint: "caminhadadoperdaoassis@gmail.com", href: "mailto:caminhadadoperdaoassis@gmail.com", externo: true },
        { label: "Telefone", hint: "(16) 3017-0571", href: "tel:+551630170571", externo: true },
        { label: "Instagram", href: "https://www.instagram.com/caminhadadoperdaodeassis/", externo: true },
        { label: "Facebook", hint: "Mosteiro de Claraval", href: "https://www.facebook.com/MosteirodeClaraval", externo: true },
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
                <Linha href="/dashboard">
                  <Texto>
                    Minha inscrição
                    <Dica>Inscrever-se, pagar e ver as suas inscrições</Dica>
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
                  {...(item.externo && /^https?:/.test(item.href)
                    ? { target: "_blank", rel: "noreferrer noopener" }
                    : {})}
                  {...(item.href === "#whatsapp"
                    ? {
                        onClick: (event: React.MouseEvent) => {
                          event.preventDefault();
                          void abrirWhatsapp();
                        },
                      }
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

        <Rodape>Caminho do Perdão · Mosteiro de Claraval</Rodape>
      </Conteudo>
    </Tela>
  );
};

const c = theme.colors;

const Tela = styled.div`
  /* Só o espaço entre as barras do app: lista curta não rola à toa. */
  min-height: calc(100vh - ${APP_CROMO});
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
