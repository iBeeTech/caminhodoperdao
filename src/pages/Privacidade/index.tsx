import React from "react";
import { ORGANIZACAO } from "../../data/organizacao";
import Documento, { QuemSomos } from "../Termos/Documento";
import EscolhaCookies from "./EscolhaCookies";

/**
 * Política de Privacidade (LGPD, Lei 13.709/2018). Descreve o que o código faz
 * de verdade. Passou a guardar um dado novo, ou a mandar dados para outra
 * empresa? Mude aqui e troque a versão em src/data/termos.ts.
 */
const Privacidade: React.FC = () => {
  // Página carregada pelo React: o navegador não rola sozinho até #cookies.
  React.useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <Documento titulo="Política de Privacidade">
      <p>
        Aqui explicamos quais dados seus o Caminho do Perdão usa, por que usa e quais são os seus
        direitos pela Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).
      </p>

      <h2>1. Quem é o responsável</h2>
      <QuemSomos />
      <p>Este é também o contato para qualquer assunto sobre os seus dados.</p>

      <h2>2. Quais dados usamos e para quê</h2>
      <ul>
        <li>
          <strong>Conta:</strong> e-mail e senha (guardada embaralhada, sem que ninguém consiga
          lê-la). Para você entrar.
        </li>
        <li>
          <strong>Cadastro e inscrição:</strong> nome, CPF (guardado criptografado), data de
          nascimento, sexo, telefone, endereço e contato de emergência. Para fazer a inscrição,
          organizar a caminhada, o credenciamento e a hospedagem.
        </li>
        <li>
          <strong>Saúde (opcional):</strong> alergia, remédio e restrição alimentar. Só para cuidar
          de você na caminhada.
        </li>
        <li>
          <strong>Pagamento:</strong> valor, situação do PIX e, se você informar, a chave PIX para
          devolução. Não recebemos a senha do seu banco.
        </li>
        <li>
          <strong>Pessoas que você inscreve:</strong> os mesmos dados de inscrição, informados por
          você com a autorização delas.
        </li>
        <li>
          <strong>O que você decide mostrar:</strong> foto do perfil, cidade no mapa, depoimentos e
          testemunhos em áudio.
        </li>
        <li>
          <strong>Fotos da caminhada:</strong> publicadas na galeria do evento.
        </li>
        <li>
          <strong>Histórico:</strong> os anos em que caminhou, medalhas, pedidos da Loja e o registro
          de quando você aceitou estes termos.
        </li>
      </ul>
      <p>
        Participar de uma peregrinação pode revelar a sua fé, e a lei protege esse dado de forma
        especial. Por isso só aparece no mapa, ou em depoimentos, quem escolhe aparecer.
      </p>

      <h2>3. Por que a lei nos permite usar</h2>
      <ul>
        <li>
          <strong>Para cumprir o combinado com você:</strong> conta, inscrição, pagamento e Loja.
        </li>
        <li>
          <strong>Com o seu consentimento:</strong> dados de saúde, mapa, foto do perfil,
          testemunhos, busca por rosto e cookies de estatística. Você pode voltar atrás quando
          quiser.
        </li>
        <li>
          <strong>Para proteger a vida:</strong> em uma emergência durante a caminhada.
        </li>
        <li>
          <strong>Por obrigação legal e para defesa de direitos:</strong> registros de pagamento e de
          aceite.
        </li>
        <li>
          <strong>Por interesse legítimo:</strong> segurança do site e registro do evento em fotos,
          respeitando o seu direito de se opor.
        </li>
      </ul>

      <h2>4. Busca de fotos pelo rosto</h2>
      <p>
        Em alguns álbuns, você pode usar uma selfie para achar as suas fotos. A selfie não sai do seu
        aparelho: o que vai para o servidor é uma sequência de números, usada só para comparar. Para
        isso funcionar, os rostos das fotos do álbum também são transformados em números, que ficam
        em um arquivo fechado, sem nomes. Usar a busca é opcional, e você pode pedir para retirarmos
        as suas fotos e os números do seu rosto.
      </p>

      <h2>5. Com quem compartilhamos</h2>
      <p>
        Não vendemos os seus dados. Têm acesso as pessoas da organização que precisam deles para a
        caminhada e o Mosteiro, para a hospedagem. Também usamos empresas que fazem o site funcionar:
      </p>
      <ul>
        <li>Cloudflare: hospeda o site, os dados e as fotos;</li>
        <li>Woovi/OpenPix: gera e confirma o PIX;</li>
        <li>Resend: envia os e-mails;</li>
        <li>Amplitude: estatística de uso, só se você permitir;</li>
        <li>
          ViaCEP, Google Fonts, OpenStreetMap e unpkg: completam o endereço pelo CEP e carregam as
          letras e o mapa. Recebem dados técnicos, como o endereço de internet (IP);
        </li>
        <li>WhatsApp: só quando você toca para falar com a gente.</li>
      </ul>
      <p>
        Algumas dessas empresas guardam dados fora do Brasil. Podemos ainda ter de entregar dados às
        autoridades, quando a lei mandar.
      </p>

      <h2 id="cookies">6. Cookies</h2>
      <p>
        Cookies e memória do navegador são pequenas anotações guardadas no seu aparelho. Usamos dois
        tipos, no site e no aplicativo:
      </p>
      <ul>
        <li>
          <strong>Necessários:</strong> mantêm você conectado, guardam o seu QR para usar sem sinal e
          lembram as suas escolhas. Sem eles o site não funciona, por isso não pedem permissão.
        </li>
        <li>
          <strong>De estatística (opcionais):</strong> mostram quais páginas são mais vistas, sem o
          seu nome, e-mail ou CPF. Ficam desligados até você permitir.
        </li>
      </ul>
      <EscolhaCookies />

      <h2>7. Por quanto tempo guardamos</h2>
      <p>
        Enquanto a sua conta existir ou enquanto o dado for necessário para o que explicamos acima.
        Depois disso, ou quando você pedir, apagamos o que não precisamos manter por lei, como os
        registros de pagamento.
      </p>

      <h2>8. Crianças e adolescentes</h2>
      <p>
        Os dados de menores de 18 anos são informados pelo responsável legal ou com a autorização
        dele, e usados só para a participação na caminhada.
      </p>

      <h2>9. Seus direitos</h2>
      <p>Você pode, de graça:</p>
      <ul>
        <li>saber se temos dados seus e receber uma cópia;</li>
        <li>corrigir o que estiver errado (boa parte, direto no Perfil);</li>
        <li>pedir para apagar, bloquear ou tornar anônimo o que não for necessário;</li>
        <li>pedir a portabilidade e saber com quem compartilhamos;</li>
        <li>retirar o consentimento ou se opor a um uso.</li>
      </ul>
      <p>
        Escreva para <a href={`mailto:${ORGANIZACAO.email}`}>{ORGANIZACAO.email}</a>. Podemos pedir
        uma confirmação de que é você mesmo. Se não ficar satisfeito, você pode reclamar à Autoridade
        Nacional de Proteção de Dados (ANPD), em gov.br/anpd.
      </p>

      <h2>10. Segurança e mudanças</h2>
      <p>
        Usamos conexão segura, criptografia do CPF e acesso restrito. Nenhum sistema é perfeito: se
        houver um problema que possa prejudicar você, avisaremos você e a ANPD. Se esta política mudar
        de forma importante, vamos mostrar a nova versão e pedir a sua confirmação.
      </p>
    </Documento>
  );
};

export default Privacidade;
