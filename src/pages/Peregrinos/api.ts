import { BadgeTier } from "../Peregrino/api";
import { clearUserToken, getUserToken } from "../../utils/auth/userSession";

/** Ponto do mapa: uma cidade, com quantas pessoas marcaram o mapa lá. */
export interface MapPoint {
  city: string;
  state: string;
  lat: number;
  lng: number;
  count: number;
  approximate: boolean;
}

export interface PublicBadge {
  id: string;
  label: string;
  tier: BadgeTier;
  year?: number;
  symbol?: string;
}

/** Quem aceitou aparecer com foto, nome e medalhas (migration 044). */
export interface MapPerson {
  id: string;
  name: string;
  city: string;
  state: string;
  pointKey: string;
  lat: number;
  lng: number;
  photoUrl: string | null;
  walks: number;
  badges: PublicBadge[];
}

export interface PilgrimMap {
  total: number;
  cities: number;
  states: number;
  points: MapPoint[];
  people: MapPerson[];
}

/** Mesma chave que o servidor põe em `MapPerson.pointKey`. */
export function pointKey(p: Pick<MapPoint, "state" | "city" | "approximate">): string {
  return p.approximate ? `${p.state}|*` : `${p.state}|${p.city}`;
}

export async function fetchPilgrimMap(fresh = false): Promise<PilgrimMap> {
  // Depois de a pessoa mudar a escolha, pula o cache do navegador (1 minuto).
  const r = await fetch("/api/peregrinos", fresh ? { cache: "no-cache" } : undefined);
  if (!r.ok) throw new Error("map_unavailable");
  const data = (await r.json()) as PilgrimMap;
  return { ...data, people: data.people ?? [] };
}

export interface MyMapChoice {
  showOnMap: boolean;
  showProfile: boolean;
  hasPhoto: boolean;
  profileBlocked: boolean;
  city: string;
  state: string;
  cityFound: boolean;
}

async function authed<T>(init?: RequestInit): Promise<T> {
  const token = getUserToken();
  if (!token) throw new Error("session_expired");
  const r = await fetch("/api/me/mapa", {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (r.status === 401 || r.status === 403) {
    clearUserToken();
    throw new Error("session_expired");
  }
  if (!r.ok) {
    const data = (await r.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || "request_failed");
  }
  return (await r.json()) as T;
}

export function fetchMyMapChoice(): Promise<MyMapChoice> {
  return authed<MyMapChoice>();
}

export function saveMyMapChoice(showOnMap: boolean, showProfile: boolean): Promise<MyMapChoice> {
  return authed<MyMapChoice>({ method: "PUT", body: JSON.stringify({ showOnMap, showProfile }) });
}

export function messageForMapError(code: string): string {
  switch (code) {
    case "map_needs_city":
      return "Seu cadastro ainda não tem cidade e estado. Preencha no seu perfil para entrar no mapa.";
    case "map_profile_minor":
      return "Só maiores de 18 anos aparecem com foto e nome no mapa.";
    case "session_expired":
      return "Sua sessão expirou. Entre de novo para mudar sua escolha.";
    default:
      return "Não foi possível salvar agora. Tente de novo em instantes.";
  }
}
