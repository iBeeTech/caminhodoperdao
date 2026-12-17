import { MapPerson, MapPoint, PilgrimMap, PublicBadge, pointKey } from "./api";

/**
 * Dados SIMULADOS do mapa, para ver como a página fica com gente nela.
 *
 * Só ligam com `?demo=1` no preview do Cloudflare (ver isDemoRequested).
 * Ninguém aqui existe: os nomes são inventados e as
 * "fotos" são iniciais desenhadas na hora, sem imagem de pessoa real.
 */

/**
 * Só no preview de um PR (`<algo>.caminhodoperdao.pages.dev`) ou na máquina de
 * quem desenvolve. O endereço `caminhodoperdao.pages.dev`, sem nada antes,
 * também serve a produção, e `main.` é o apelido da produção; os dois ficam de
 * fora.
 */
export function isDemoRequested(search: string, hostname: string): boolean {
  if (new URLSearchParams(search).get("demo") !== "1") return false;
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    (/^[a-z0-9-]+\.caminhodoperdao\.pages\.dev$/.test(hostname) && !hostname.startsWith("main."))
  );
}

const CIDADES: Array<{ city: string; state: string; lat: number; lng: number; extras: number }> = [
  { city: "Franca", state: "SP", lat: -20.5352, lng: -47.4039, extras: 9 },
  { city: "Claraval", state: "MG", lat: -20.3970, lng: -47.2768, extras: 2 },
  { city: "Ribeirão Preto", state: "SP", lat: -21.1699, lng: -47.8099, extras: 3 },
  { city: "Uberaba", state: "MG", lat: -19.7472, lng: -47.9381, extras: 1 },
  { city: "Ibiraci", state: "MG", lat: -20.4610, lng: -47.1222, extras: 0 },
  { city: "Batatais", state: "SP", lat: -20.8929, lng: -47.5921, extras: 1 },
  { city: "São Paulo", state: "SP", lat: -23.5329, lng: -46.6395, extras: 2 },
  { city: "Belo Horizonte", state: "MG", lat: -19.9102, lng: -43.9266, extras: 0 },
  { city: "Uberlândia", state: "MG", lat: -18.9186, lng: -48.2772, extras: 0 },
  { city: "Brasília", state: "DF", lat: -15.7795, lng: -47.9297, extras: 0 },
];

const NOMES = [
  "Ana Souza", "Bruno Lima", "Carla Mendes", "Diego Rocha", "Elisa Prado", "Fábio Nunes",
  "Gabriela Reis", "Heitor Campos", "Isabela Duarte", "João Pedro Alves", "Karina Lopes",
  "Lucas Moreira", "Marina Teixeira", "Nicolas Barros", "Olívia Castro", "Paulo Henrique Dias",
  "Rafaela Pinto", "Samuel Freitas", "Tatiane Gomes", "Vinícius Ramos", "Yara Monteiro",
];

/** Quantas pessoas com foto em cada cidade, na ordem de CIDADES. */
const COM_FOTO = [6, 3, 3, 2, 1, 1, 2, 1, 1, 1];

const CORES = ["#1d2c5e", "#34488f", "#c8930f", "#0f6b46", "#6b3fa0", "#b34a1a", "#2f5d8a", "#6d1725"];

function iniciais(nome: string): string {
  const partes = nome.split(" ");
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

/** "Foto" de mentira: círculo colorido com as iniciais, como SVG. */
function avatar(nome: string, i: number): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">` +
    `<rect width="96" height="96" fill="${CORES[i % CORES.length]}"/>` +
    `<text x="48" y="60" font-family="Arial, sans-serif" font-size="38" font-weight="700" ` +
    `fill="#ffffff" text-anchor="middle">${iniciais(nome)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Medalhas no mesmo formato das de verdade (ver functions/_utils/badges.ts). */
function medalhas(anos: number[], servo: boolean): PublicBadge[] {
  if (anos.length === 0) return servo ? [{ id: "servo", label: "Servo", tier: "servo", symbol: "✚" }] : [];
  const lista: PublicBadge[] = anos.map(ano => ({
    id: `ano-${ano}`,
    label: `Peregrino ${ano}`,
    tier: "bronze" as const,
    year: ano,
  }));
  lista.push({ id: "primeira", label: "Primeira caminhada", tier: "primeira", symbol: "1" });
  for (let m = 5; m <= anos.length; m += 5) {
    lista.push({ id: `prata-${m}`, label: `${m} caminhadas`, tier: "prata", symbol: String(m) });
  }
  for (let m = 10; m <= anos.length; m += 10) {
    lista.push({ id: `ouro-${m}`, label: `${m} caminhadas`, tier: "ouro", symbol: String(m) });
  }
  if (anos.length >= 5) lista.push({ id: "veterano", label: "Veterano", tier: "veterano", symbol: "✦" });
  if (anos.includes(2008)) lista.push({ id: "fundador", label: "Fundador", tier: "fundador", symbol: "✝" });
  if (servo) lista.push({ id: "servo", label: "Servo", tier: "servo", symbol: "✚" });
  return lista;
}

export function demoPilgrimMap(): PilgrimMap {
  const points: MapPoint[] = [];
  const people: MapPerson[] = [];
  let n = 0;

  CIDADES.forEach((cidade, idx) => {
    const comFoto = COM_FOTO[idx];
    const ponto: MapPoint = {
      city: cidade.city,
      state: cidade.state,
      lat: cidade.lat,
      lng: cidade.lng,
      count: comFoto + cidade.extras,
      approximate: false,
    };
    points.push(ponto);

    for (let k = 0; k < comFoto; k += 1) {
      const nome = NOMES[n % NOMES.length];
      // Quantidade de caminhadas variada: de 0 a 19, para aparecer de tudo.
      const quantas = (n * 7) % 20;
      const anos = Array.from({ length: quantas }, (_, i) => 2026 - i);
      people.push({
        id: `demo${String(n).padStart(12, "0")}`,
        name: nome.split(" ").length > 2 ? `${nome.split(" ")[0]} ${nome.split(" ").slice(-1)[0]}` : nome,
        city: cidade.city,
        state: cidade.state,
        pointKey: pointKey(ponto),
        lat: cidade.lat,
        lng: cidade.lng,
        // Um em cada cinco sem foto, para ver as iniciais de quem não pôs foto.
        photoUrl: n % 5 === 4 ? null : avatar(nome, n),
        walks: anos.length,
        badges: medalhas(anos, n % 6 === 1),
      });
      n += 1;
    }
  });

  points.sort((a, b) => b.count - a.count);
  return {
    total: points.reduce((soma, p) => soma + p.count, 0),
    cities: points.length,
    states: new Set(points.map(p => p.state)).size,
    points,
    people: people.sort((a, b) => b.walks - a.walks || a.name.localeCompare(b.name, "pt-BR")),
  };
}
