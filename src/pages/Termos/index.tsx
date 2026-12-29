import React from "react";
import Documento, { QuemSomos } from "./Documento";

/**
 * Termos de Uso. Descreve o que o site faz hoje: mudou uma regra (prazo do PIX,
 * transferência, loja), mude aqui e em src/data/termos.ts.
 */
const Termos: React.FC = () => (
  <Documento titulo="Termos de Uso">
    <p>
      Estas são as regras para usar o site e o aplicativo do Caminho do Perdão. Ao criar a conta ou
      ao marcar que aceita, você concorda com elas.
    </p>

    <h2>1. Quem somos</h2>
    <QuemSomos />

    <h2>2. Sua conta</h2>
    <ul>
      <li>A conta é pessoal. Informe dados verdadeiros e mantenha-os atualizados.</li>
      <li>Guarde a sua senha e não a passe para ninguém.</li>
      <li>Menor de 18 anos só participa com o cadastro feito ou autorizado pelo responsável legal.</li>
      <li>Ao cadastrar outra pessoa, você declara que tem a autorização dela ou do responsável.</li>
    </ul>

    <h2>3. Inscrição e pagamento</h2>
    <ul>
      <li>As datas, as vagas e o valor de cada caminhada aparecem no site antes da inscrição.</li>
      <li>Cada CPF pode ter uma inscrição por caminhada.</li>
      <li>
        O pagamento é por PIX. A vaga só é garantida depois que o pagamento é confirmado. Sem
        pagamento no prazo informado na tela, a inscrição é cancelada.
      </li>
      <li>
        Para caminhar, é preciso aceitar também o{" "}
        <a href="/responsabilityTerms">termo de responsabilidade</a>, que fala dos riscos e cuidados.
      </li>
    </ul>

    <h2>4. Cancelamento, devolução e transferência</h2>
    <ul>
      <li>Você pode cancelar a inscrição em Meu Caminho.</li>
      <li>
        Se ela já estava paga, o pedido de devolução vai para a organização. Valem sempre os
        direitos que a lei garante a você.
      </li>
      <li>
        Você pode transferir a inscrição para outra pessoa em Meu Caminho, enquanto não tiver feito
        o credenciamento. Depois de transferida, ela passa a ser da outra pessoa.
      </li>
    </ul>

    <h2>5. Loja</h2>
    <p>
      Os itens da Loja são pagos à parte da inscrição e retirados no credenciamento, no dia da
      caminhada. O pedido pode ser cancelado em “Meus pedidos” enquanto o PIX não foi pago. Depois
      disso, fale com a organização.
    </p>

    <h2>6. Fotos, depoimentos e testemunhos</h2>
    <ul>
      <li>O que você envia continua sendo seu. Envie só o que é seu ou que você pode usar.</li>
      <li>Não envie conteúdo ofensivo, falso ou que exponha outra pessoa.</li>
      <li>A organização pode recusar ou retirar conteúdo que desrespeite estas regras.</li>
      <li>Para pedir a retirada de uma foto sua, escreva para o nosso e-mail.</li>
    </ul>

    <h2>7. Uso correto</h2>
    <p>
      Não é permitido tentar entrar na conta de outra pessoa, copiar dados dos peregrinos, atrapalhar
      o funcionamento do site ou usar robôs para fazer inscrições.
    </p>

    <h2>8. Seus dados</h2>
    <p>
      O cuidado com os seus dados está explicado na{" "}
      <a href="/privacidade">Política de Privacidade</a>.
    </p>

    <h2>9. Mudanças e lei aplicável</h2>
    <p>
      Se estes termos mudarem de forma importante, vamos pedir o seu aceite de novo. Vale a lei
      brasileira, e você pode procurar a Justiça da cidade onde mora.
    </p>
  </Documento>
);

export default Termos;
