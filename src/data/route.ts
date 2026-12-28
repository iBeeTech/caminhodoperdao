/**
 * A rota do Caminho, como no mapa enviado pelo organizador em 28/12/2026.
 * Os nomes e a ordem das paradas são os do próprio link do Google Maps.
 */
export const ROUTE_MAP_URL = "https://maps.app.goo.gl/p3cmLwpZMWyBYXmC6";

export interface RouteStop {
  name: string;
  detail: string;
}

export const ROUTE_STOPS: RouteStop[] = [
  { name: "Mosteiro de Claraval", detail: "Ponto de partida, em Claraval (MG)." },
  { name: "Capela Andrades", detail: "No meio do percurso, na zona rural de Claraval." },
  {
    name: "Capela São Francisco de Assis",
    detail: "Ponto de chegada, às margens da Represa do Rio Grande.",
  },
];
