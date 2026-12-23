import { createGlobalStyle } from "styled-components";

export const GlobalStyle = createGlobalStyle`
  *, *::before, *::after {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  :focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.gradientStart};
    outline-offset: 3px;
  }

  :focus:not(:focus-visible) {
    outline: none;
  }

  body {
    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
    line-height: 1.6;
    color: ${({ theme }) => theme.colors.text};
    background: ${({ theme }) => theme.colors.background};
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    scroll-behavior: smooth;
    /* Palavra maior que a linha (título grande numa tela de 320px, e-mail,
       endereço) quebra em vez de empurrar a página para o lado. Só age
       quando a palavra não cabe. Vale para texto em bloco comum: dentro de
       flex ou grid o item ainda precisa de min-width: 0 para encolher
       (ex.: os passos de /instalar). */
    overflow-wrap: break-word;
  }

  #root {
    min-height: 100vh;
  }

  a {
    color: inherit;
    text-decoration: none;
  }

  a, button, input, select, textarea {
    font: inherit;
  }

  /* Os campos de senha têm o próprio "olhinho" (PasswordField); o botão nativo
     do Edge apareceria do lado e seriam dois olhos. */
  input::-ms-reveal,
  input::-ms-clear {
    display: none;
  }
`;
