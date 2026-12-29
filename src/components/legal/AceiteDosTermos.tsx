import React from "react";
import { useLocation } from "react-router-dom";
import styled from "styled-components";
import { identificacao } from "../../data/organizacao";
import { sairDaConta } from "../../utils/auth/sairDaConta";
import { useUserSession } from "../../utils/auth/useUserSession";
import { hasStoredConsent, saveConsent } from "../../utils/consent";
import { aceitouNesteAparelho, consultarAceite, registrarAceite } from "./termosApi";

/**
 * Tela de aceite, por cima do site e do app, para quem entrou na conta e ainda
 * não aceitou os termos em vigor (pedido de 29/12/2026). Vale para contas
 * novas e antigas, e volta quando a versão dos textos muda.
 *
 * - A estatística é uma caixa separada, opcional e desmarcada: consentimento
 *   amarrado ao login não seria livre, e a LGPD não o aceitaria.
 * - Falha de rede ou do servidor NÃO bloqueia ninguém: fica para o próximo
 *   acesso.
 * - /meu-qr nunca é bloqueado: é a tela da fila do credenciamento.
 */
const SEM_ACEITE = [
  /^\/(termos|privacidade|responsabilityTerms|entrar|meu-qr|error)(\/|$)/,
  /^\/(admin|staff|upload-fotos)(\/|$)/,
];

const AceiteDosTermos: React.FC = () => {
  const { email } = useUserSession();
  const { pathname } = useLocation();
  const [pendente, setPendente] = React.useState<string | null>(null);
  const [aceita, setAceita] = React.useState(false);
  const [estatistica, setEstatistica] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const tituloRef = React.useRef<HTMLHeadingElement>(null);

  const livre = SEM_ACEITE.some(re => re.test(pathname));

  React.useEffect(() => {
    if (!email || livre || aceitouNesteAparelho(email)) return;
    let ativo = true;
    consultarAceite(email)
      .then(ok => ativo && setPendente(ok ? null : email))
      .catch(() => undefined); // sem resposta, não bloqueia (ver acima)
    return () => {
      ativo = false;
    };
  }, [email, livre]);

  const aberto = !!email && pendente === email && !livre;

  React.useEffect(() => {
    if (!aberto) return;
    tituloRef.current?.focus();
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, [aberto]);

  if (!aberto) return null;

  const perguntaEstatistica = !hasStoredConsent();

  const confirmar = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!aceita || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      await registrarAceite(email);
      if (perguntaEstatistica) saveConsent(estatistica);
      setPendente(null);
    } catch (e) {
      setErro(
        (e as Error)?.message === "terms_outdated"
          ? "Os termos acabaram de mudar. Recarregue a página para ler a versão nova."
          : "Não foi possível salvar agora. Confira a internet e tente de novo."
      );
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Fundo>
      <Caixa role="dialog" aria-modal="true" aria-labelledby="aceite-titulo" onSubmit={confirmar}>
        <h2 id="aceite-titulo" ref={tituloRef} tabIndex={-1}>
          Seus dados e as regras do Caminho
        </h2>
        <p>Antes de continuar, leia e aceite os nossos termos. Em resumo:</p>
        <ul>
          <li>Usamos seus dados para cuidar da sua conta, da inscrição e da caminhada.</li>
          <li>Não vendemos seus dados.</li>
          <li>Dados de saúde são opcionais e servem para cuidar de você no percurso.</li>
          <li>Você pode pedir para ver, corrigir ou apagar seus dados.</li>
        </ul>

        <Opcao>
          <input type="checkbox" checked={aceita} onChange={e => setAceita(e.target.checked)} />
          <span>
            Li e aceito os <a href="/termos">Termos de Uso</a> e li a{" "}
            <a href="/privacidade">Política de Privacidade</a>.
          </span>
        </Opcao>
        {perguntaEstatistica && (
          <Opcao>
            <input
              type="checkbox"
              checked={estatistica}
              onChange={e => setEstatistica(e.target.checked)}
            />
            <span>
              Opcional: permito <a href="/privacidade#cookies">cookies de estatística</a>, para
              ajudar a melhorar o site e o app.
            </span>
          </Opcao>
        )}

        {erro && <Erro role="alert">{erro}</Erro>}
        <Continuar type="submit" disabled={!aceita || enviando}>
          {enviando ? "Salvando..." : "Aceitar e continuar"}
        </Continuar>
        <Sair type="button" onClick={() => sairDaConta()}>
          Não aceito, sair da conta
        </Sair>
        {identificacao() && <Rodape>{identificacao()}</Rodape>}
      </Caixa>
    </Fundo>
  );
};

const Fundo = styled.div`
  position: fixed;
  inset: 0;
  /* Acima do aviso de cookies (9999): a escolha está aqui dentro. */
  z-index: 10000;
  display: flex;
  overflow-y: auto;
  padding: 16px;
  background: rgba(15, 23, 42, 0.65);
`;

const Caixa = styled.form`
  width: 100%;
  max-width: 480px;
  margin: auto;
  padding: 24px 20px;
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.colors.surface};
  color: ${({ theme }) => theme.colors.text};
  line-height: 1.5;

  h2 {
    margin: 0 0 8px;
    font-size: 1.3rem;
    color: ${({ theme }) => theme.colors.primary};
    outline: none;
  }

  p {
    margin: 0 0 8px;
  }

  ul {
    margin: 0 0 16px;
    padding-left: 20px;
  }

  li + li {
    margin-top: 4px;
  }

  a {
    color: ${({ theme }) => theme.colors.secondary};
    font-weight: 700;
    text-decoration: underline;
  }
`;

const Opcao = styled.label`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px;
  margin-bottom: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  cursor: pointer;

  input {
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    margin: 1px 0 0;
  }
`;

const Erro = styled.p`
  color: ${({ theme }) => theme.colors.error};
`;

const Continuar = styled.button`
  width: 100%;
  min-height: 48px;
  margin-top: 6px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.colors.primary};
  color: #fff;
  font: inherit;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    background: #e5e7eb;
    color: #6b7280;
    cursor: not-allowed;
  }
`;

const Sair = styled.button`
  display: block;
  min-height: 44px;
  margin: 6px auto 0;
  border: none;
  background: none;
  color: ${({ theme }) => theme.colors.muted};
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
`;

const Rodape = styled.p`
  text-align: center;
  font-size: 0.8rem;
  color: ${({ theme }) => theme.colors.muted};
`;

export default AceiteDosTermos;
