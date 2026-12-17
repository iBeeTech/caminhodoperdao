import { ESTADOS, MUNICIPIOS } from "../_data/municipios";

/**
 * Mapa /peregrinos (bloco 6 do Planning.md).
 *
 * O que sai daqui é PÚBLICO, então a regra é estreita de propósito:
 *
 * - Só entra quem marcou "quero aparecer no mapa" no /perfil (opt-in, padrão
 *   desligado, migration 042).
 * - Só sai CIDADE AGREGADA: "12 peregrinos de Franca/SP". Nenhum nome, foto,
 *   e-mail, CEP ou endereço passa por esta função — ela nem recebe esses campos.
 * - O ponto é o CENTRO da cidade (coordenada do IBGE), não o CEP. Assim o pin
 *   nunca cai perto da casa de ninguém.
 * - A cidade que não casa com a lista do IBGE (erro de digitação) é somada em
 *   "outras cidades" do estado, no centro do estado. Ela não vira um ponto com o
 *   texto que a pessoa digitou, que poderia ser um endereço.
 */

export interface MapSourceRow {
  city: string | null;
  state: string | null;
}

export interface MapPoint {
  /** Nome oficial da cidade, ou "Outras cidades" quando não casou. */
  city: string;
  state: string;
  lat: number;
  lng: number;
  count: number;
  /** true = ponto no centro do estado, somando cidades que não casaram. */
  approximate: boolean;
}

export interface PilgrimMap {
  total: number;
  cities: number;
  states: number;
  points: MapPoint[];
}

/** Mesma normalização do script que gerou `_data/municipios.ts`. */
export function normalizeCityName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Alguns nomes que o CEP e as pessoas escrevem diferente do IBGE. */
const APELIDOS: Record<string, string> = {
  "SP|sao paulo capital": "SP|sao paulo",
  "RJ|rio de janeiro capital": "RJ|rio de janeiro",
  "MG|bh": "MG|belo horizonte",
};

export function locateCity(
  city: string,
  state: string
): { city: string; lat: number; lng: number } | null {
  const uf = state.trim().toUpperCase();
  const chave = `${uf}|${normalizeCityName(city)}`;
  const achado = MUNICIPIOS[APELIDOS[chave] ?? chave];
  if (!achado) return null;
  return { city: achado[0], lat: achado[1], lng: achado[2] };
}

/** Soma as pessoas por cidade. Linha sem estado válido fica de fora. */
export function aggregatePilgrims(rows: MapSourceRow[]): PilgrimMap {
  const pontos = new Map<string, MapPoint>();
  let total = 0;

  for (const row of rows) {
    const uf = (row.state ?? "").trim().toUpperCase();
    const centroDoEstado = ESTADOS[uf];
    if (!centroDoEstado) continue;

    const local = row.city ? locateCity(row.city, uf) : null;
    const chave = local ? `${uf}|${local.city}` : `${uf}|*`;
    const atual = pontos.get(chave);
    if (atual) {
      atual.count += 1;
    } else {
      pontos.set(chave, {
        city: local ? local.city : "Outras cidades",
        state: uf,
        lat: local ? local.lat : centroDoEstado[0],
        lng: local ? local.lng : centroDoEstado[1],
        count: 1,
        approximate: !local,
      });
    }
    total += 1;
  }

  const points = Array.from(pontos.values()).sort(
    (a, b) => b.count - a.count || a.state.localeCompare(b.state) || a.city.localeCompare(b.city)
  );

  return {
    total,
    cities: points.filter(p => !p.approximate).length,
    states: new Set(points.map(p => p.state)).size,
    points,
  };
}
