import { Badge, buildBadges } from "./badges";
import { ESTADOS } from "../_data/municipios";
import { locateCity } from "./pilgrimMap";

/**
 * As pessoas que aparecem com foto, nome e medalhas no mapa /peregrinos.
 *
 * Só entra quem aceitou o consentimento NOVO (migration 044). Quem marcou o
 * mapa na versão antiga continua só sendo contado na cidade (ver
 * `aggregatePilgrims`): aquele texto prometia que nome e foto não apareciam.
 *
 * O que sai daqui é PÚBLICO. Por isso a função recebe as linhas do banco e
 * devolve só o necessário: nome curto, cidade, um link de foto por id
 * aleatório e as medalhas. E-mail, telefone, CPF, CEP e endereço não entram
 * nem na entrada.
 */

/**
 * Quem entra no mapa, nas duas camadas. Sem exigir ano declarado ou inscrição
 * paga: o consentimento é a escolha ativa e o e-mail confirmado tira o cadastro
 * abandonado (ver GET /api/peregrinos).
 */
export const MAP_BASE_WHERE = `u.show_on_map = 1
    AND u.email_confirmed_at IS NOT NULL
    AND u.state IS NOT NULL AND u.state <> ''`;

export interface PersonSourceRow {
  map_public_id: string | null;
  name: string | null;
  city: string | null;
  state: string | null;
  date_of_birth: string | null;
  photo_updated_at: number | null;
  is_staff: number | null;
}

/** Medalha como vai para a página pública: sem o texto em segunda pessoa. */
export type PublicBadge = Pick<Badge, "id" | "label" | "tier" | "year" | "symbol">;

export interface MapPerson {
  id: string;
  name: string;
  city: string;
  state: string;
  /** Mesma chave do ponto em `aggregatePilgrims`, para a tela juntar os dois. */
  pointKey: string;
  lat: number;
  lng: number;
  /** URL da foto, ou null quando a pessoa não tem foto no perfil. */
  photoUrl: string | null;
  walks: number;
  badges: PublicBadge[];
}

/**
 * "Cassio Silva Takarada" vira "Cassio Takarada": primeiro nome e último
 * sobrenome, como no crachá. Os do meio ficam de fora porque não ajudam a
 * reconhecer ninguém e só expõem mais.
 */
export function publicName(name: string | null): string {
  const partes = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "Peregrino";
  if (partes.length === 1) return partes[0];
  return `${partes[0]} ${partes[partes.length - 1]}`;
}

/**
 * Menor de idade conhecido não aparece com foto, mesmo que tenha marcado. Sem
 * data de nascimento a regra é o que a pessoa declarou no consentimento
 * ("tenho 18 anos ou mais").
 */
export function isKnownMinor(dateOfBirth: string | null, now: Date = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth ?? "");
  if (!m) return false;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let idade = now.getUTCFullYear() - ano;
  const aindaNaoFez =
    now.getUTCMonth() + 1 < mes || (now.getUTCMonth() + 1 === mes && now.getUTCDate() < dia);
  if (aindaNaoFez) idade -= 1;
  return idade < 18;
}

export function photoUrlFor(publicId: string, photoUpdatedAt: number | null): string | null {
  if (!photoUpdatedAt) return null;
  return `/api/peregrinos/foto/${publicId}?v=${photoUpdatedAt}`;
}

/** Id público: 16 caracteres hexadecimais aleatórios. */
export function newMapPublicId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}

export function isMapPublicId(value: string): boolean {
  return /^[0-9a-f]{16}$/.test(value);
}

export function buildPeople(
  rows: PersonSourceRow[],
  yearsByPublicId: Map<string, number[]>,
  now: Date = new Date()
): MapPerson[] {
  const pessoas: MapPerson[] = [];
  for (const row of rows) {
    if (!row.map_public_id) continue;
    if (isKnownMinor(row.date_of_birth, now)) continue;

    const uf = (row.state ?? "").trim().toUpperCase();
    const centroDoEstado = ESTADOS[uf];
    if (!centroDoEstado) continue;
    const local = row.city ? locateCity(row.city, uf) : null;

    const anos = yearsByPublicId.get(row.map_public_id) ?? [];
    const badges = buildBadges(anos, { isStaff: row.is_staff === 1 }).map(
      ({ id, label, tier, year, symbol }) => ({ id, label, tier, year, symbol })
    );

    pessoas.push({
      id: row.map_public_id,
      name: publicName(row.name),
      city: local ? local.city : "Outras cidades",
      state: uf,
      pointKey: local ? `${uf}|${local.city}` : `${uf}|*`,
      lat: local ? local.lat : centroDoEstado[0],
      lng: local ? local.lng : centroDoEstado[1],
      photoUrl: photoUrlFor(row.map_public_id, row.photo_updated_at),
      walks: new Set(anos).size,
      badges,
    });
  }
  return pessoas.sort((a, b) => b.walks - a.walks || a.name.localeCompare(b.name, "pt-BR"));
}
