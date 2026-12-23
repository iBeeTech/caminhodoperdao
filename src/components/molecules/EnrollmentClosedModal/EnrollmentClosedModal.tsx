import React from "react";
import styled from "styled-components";
import {
  Actions,
  CloseButton,
  Dialog,
  Intro,
  Overlay,
  PrimaryButton,
  Title,
} from "../InfoModal/InfoModal.styles";

const SecondaryButton = styled(PrimaryButton)`
  color: ${({ theme }) => theme.colors.primary};
  background: transparent;
  border: 1px solid ${({ theme }) => theme.colors.primary};
`;

/**
 * "As inscrições estão encerradas" — o que o botão de inscrição abre quando a
 * flag `enrollment` está desligada.
 *
 * Existe para o botão não mentir: quem clica em "Criar conta" na home quase
 * sempre quer se inscrever, e a inscrição está fechada. Desde 23/12/2026 criar
 * conta é livre o ano todo, então a janela avisa e oferece seguir para o
 * cadastro; a inscrição em si fica no Meu Caminho quando abrir.
 *
 * Reaproveita o vestuário do `InfoModal` de propósito: são a mesma janela para
 * quem olha, e duplicar os estilos faria as duas divergirem no primeiro ajuste.
 */

interface EnrollmentClosedModalProps {
  open: boolean;
  onClose: () => void;
  /** Segue para o cadastro (criar conta é livre mesmo com inscrições encerradas). */
  onCreateAccount?: () => void;
}

const EnrollmentClosedModal: React.FC<EnrollmentClosedModalProps> = ({
  open,
  onClose,
  onCreateAccount,
}) => {
  const dialogRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;

    dialogRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <Overlay onClick={onClose}>
      <Dialog
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="enrollment-closed-title"
        tabIndex={-1}
        onClick={event => event.stopPropagation()}
      >
        <CloseButton type="button" aria-label="Fechar" onClick={onClose}>
          ×
        </CloseButton>

        <Title id="enrollment-closed-title">As inscrições estão encerradas</Title>

        <Intro>
          Não é possível se inscrever no momento. Você já pode criar sua conta: quando as
          inscrições da próxima edição abrirem, a inscrição fica disponível nela, e avisamos
          aqui no site e nas redes da Caminhada.
        </Intro>

        <Actions>
          {/* Ordem: no celular `Actions` usa column-reverse, então o último
              botão (a ação principal) fica em cima. */}
          <SecondaryButton type="button" onClick={onClose}>
            {onCreateAccount ? "Agora não" : "Entendi"}
          </SecondaryButton>
          {onCreateAccount && (
            <PrimaryButton type="button" onClick={onCreateAccount}>
              Criar conta
            </PrimaryButton>
          )}
        </Actions>
      </Dialog>
    </Overlay>
  );
};

export default EnrollmentClosedModal;
