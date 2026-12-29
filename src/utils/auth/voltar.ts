/**
 * Para onde o login pode devolver a pessoa (`/entrar?voltar=/loja`).
 *
 * Só caminhos internos desta lista: aceitar qualquer endereço faria do login
 * um redirecionador para site de golpe. As telas das abas do app entram aqui
 * porque, no app instalado, quem abre qualquer tela sem estar logado passa
 * antes pelo login (ver AppGuard em components/app/AppChrome).
 */
export const VOLTAR_PERMITIDOS = [
  "/loja",
  "/peregrinos",
  "/perfil",
  "/meu-qr",
  "/dashboard",
  "/informacoes",
  "/perguntas",
  "/gallery",
  "/mais",
  "/memorias",
  "/medalhas",
  "/depoimentos",
  "/testemunhos",
];

/** Álbum de um ano e o pedido de fotos (`/gallery/2025`, `/gallery/pedido`). */
const GALERIA = /^\/gallery\/(\d{4}|pedido)$/;

export function voltarPermitido(caminho: string): boolean {
  return VOLTAR_PERMITIDOS.includes(caminho) || GALERIA.test(caminho);
}

/** Destino depois do login, a partir da query (`?voltar=`). Padrão: Meu Caminho. */
export function destinoDepoisDoLogin(search: string): string {
  const voltar = new URLSearchParams(search).get("voltar");
  return voltar && voltarPermitido(voltar) ? voltar : "/dashboard";
}
