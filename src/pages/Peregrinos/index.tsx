import React from "react";
import { Link } from "react-router-dom";
import { Header } from "../../components";
import { theme } from "../../styles/theme";
import { useUserSession } from "../../utils/auth/useUserSession";

/**
 * `/peregrinos` — de onde vêm os peregrinos (bloco 6 do Planning.md).
 *
 * Privacidade, decidida assim na falta de resposta às perguntas do bloco 6:
 * - só aparece quem marcou no /perfil (opt-in, padrão desligado);
 * - o mapa mostra CIDADE AGREGADA ("12 peregrinos de Franca/SP"), sem nome,
 *   foto ou endereço, com o ponto no centro da cidade;
 * - a página é pública, porque não há dado pessoal nela.
 *
 * O Leaflet vem de CDN, sob demanda, só nesta rota (com SRI): a landing não
 * paga pelo peso do mapa, e o projeto não ganha dependência nova. Se o CDN
 * falhar, a lista por cidade abaixo do mapa continua mostrando tudo.
 */

const c = theme.colors;

interface MapPoint {
  city: string;
  state: string;
  lat: number;
  lng: number;
  count: number;
  approximate: boolean;
}

interface PilgrimMap {
  total: number;
  cities: number;
  states: number;
  points: MapPoint[];
}

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_CSS_SRI = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const LEAFLET_JS_SRI = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";

type LeafletGlobal = any;

let leafletPromise: Promise<LeafletGlobal> | null = null;

function loadLeaflet(): Promise<LeafletGlobal> {
  const w = window as unknown as { L?: LeafletGlobal };
  if (w.L) return Promise.resolve(w.L);
  if (leafletPromise) return leafletPromise;

  leafletPromise = new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = LEAFLET_CSS;
    css.integrity = LEAFLET_CSS_SRI;
    css.crossOrigin = "";
    document.head.appendChild(css);

    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.integrity = LEAFLET_JS_SRI;
    script.crossOrigin = "";
    script.async = true;
    script.onload = () => (w.L ? resolve(w.L) : reject(new Error("leaflet_missing")));
    script.onerror = () => {
      leafletPromise = null;
      reject(new Error("leaflet_load_failed"));
    };
    document.head.appendChild(script);
  });
  return leafletPromise;
}

const s: Record<string, React.CSSProperties> = {
  page: { maxWidth: 1080, margin: "0 auto", padding: "24px 16px 64px", color: c.text },
  title: { margin: "8px 0 4px", fontSize: 28, color: c.primary },
  lead: { margin: "0 0 16px", color: c.muted, lineHeight: 1.6 },
  stats: { display: "flex", gap: 12, flexWrap: "wrap", margin: "0 0 16px" },
  stat: {
    flex: "1 1 160px",
    background: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: theme.radius.md,
    padding: "12px 16px",
  },
  statNumber: { fontSize: 26, fontWeight: 700, color: c.primary, margin: 0 },
  statLabel: { fontSize: 13, color: c.muted, margin: 0 },
  map: {
    width: "100%",
    height: 480,
    borderRadius: theme.radius.lg,
    border: `1px solid ${c.border}`,
    background: c.background,
  },
  privacy: {
    marginTop: 16,
    padding: "12px 16px",
    borderRadius: theme.radius.md,
    background: c.goldSoft,
    border: `1px solid ${c.goldDark}`,
    fontSize: 14,
    lineHeight: 1.6,
  },
  list: { marginTop: 24, columns: "260px 3", columnGap: 24, padding: 0, listStyle: "none" },
  item: { breakInside: "avoid", padding: "6px 0", borderBottom: `1px solid ${c.border}`, fontSize: 14 },
  error: { color: c.error },
};

function plural(n: number, um: string, varios: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
}

function describe(p: MapPoint): string {
  const onde = p.approximate ? `outras cidades de ${p.state}` : `${p.city}/${p.state}`;
  return `${plural(p.count, "peregrino", "peregrinos")} de ${onde}`;
}

const Peregrinos: React.FC = () => {
  const [data, setData] = React.useState<PilgrimMap | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [mapFailed, setMapFailed] = React.useState(false);
  const mapRef = React.useRef<HTMLDivElement>(null);
  // O mesmo critério do cabeçalho: token vencido não conta como logado, senão
  // o texto mandaria clicar numa foto que o cabeçalho não mostra.
  const { isLoggedIn } = useUserSession();

  React.useEffect(() => {
    let active = true;
    fetch("/api/peregrinos")
      .then(r => (r.ok ? (r.json() as Promise<PilgrimMap>) : Promise.reject(new Error("map_unavailable"))))
      .then(json => {
        if (active) setData(json);
      })
      .catch(() => active && setError("Não foi possível carregar o mapa agora."));
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (!data || !data.points.length || !mapRef.current) return;
    let map: LeafletGlobal = null;
    let cancelled = false;

    loadLeaflet()
      .then(L => {
        if (cancelled || !mapRef.current) return;
        map = L.map(mapRef.current, { scrollWheelZoom: false }).setView([-15.8, -47.9], 4);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 12,
          attribution: "&copy; colaboradores do OpenStreetMap",
        }).addTo(map);

        const maior = Math.max(...data.points.map(p => p.count));
        const bounds: [number, number][] = [];
        for (const p of data.points) {
          // Raio pela raiz da contagem: a área do círculo cresce com o número.
          const radius = 6 + 18 * Math.sqrt(p.count / maior);
          L.circleMarker([p.lat, p.lng], {
            radius,
            color: c.primary,
            weight: 1,
            fillColor: p.approximate ? c.secondary : c.gold,
            fillOpacity: 0.75,
          })
            .bindTooltip(describe(p))
            .addTo(map);
          bounds.push([p.lat, p.lng]);
        }
        if (bounds.length > 1) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 7 });
        else map.setView(bounds[0], 7);
      })
      .catch(() => !cancelled && setMapFailed(true));

    return () => {
      cancelled = true;
      if (map) map.remove();
    };
  }, [data]);

  return (
    <>
      <Header />
      <main style={s.page}>
        <h1 style={s.title}>De onde vêm os peregrinos</h1>
        <p style={s.lead}>
          O Caminho do Perdão reúne gente de muitas cidades. Cada ponto é uma cidade; quanto maior, mais
          peregrinos vêm de lá.
        </p>

        {error && <p style={s.error}>{error}</p>}
        {!data && !error && <p>Carregando...</p>}

        {data && (
          <>
            <div style={s.stats}>
              <div style={s.stat}>
                <p style={s.statNumber}>{data.total.toLocaleString("pt-BR")}</p>
                <p style={s.statLabel}>peregrinos no mapa</p>
              </div>
              <div style={s.stat}>
                <p style={s.statNumber}>{data.cities.toLocaleString("pt-BR")}</p>
                <p style={s.statLabel}>cidades</p>
              </div>
              <div style={s.stat}>
                <p style={s.statNumber}>{data.states.toLocaleString("pt-BR")}</p>
                <p style={s.statLabel}>estados</p>
              </div>
            </div>

            {data.points.length === 0 ? (
              <p>Ainda não há peregrinos no mapa. Seja o primeiro!</p>
            ) : (
              <>
                {!mapFailed && (
                  <div ref={mapRef} style={s.map} role="img" aria-label="Mapa das cidades dos peregrinos" />
                )}
                {mapFailed && <p style={s.error}>O mapa não carregou, mas a lista abaixo mostra todas as cidades.</p>}
                <ul style={s.list} aria-label="Peregrinos por cidade">
                  {data.points.map(p => (
                    <li key={`${p.state}-${p.city}`} style={s.item}>
                      <strong>{p.approximate ? `Outras cidades (${p.state})` : `${p.city}/${p.state}`}</strong>:{" "}
                      {plural(p.count, "peregrino", "peregrinos")}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}

        <div style={s.privacy}>
          <strong>Sua privacidade.</strong> Só aparece aqui quem escolheu aparecer. O mapa mostra apenas
          quantas pessoas são de cada cidade: nenhum nome, foto ou endereço. Quer entrar no mapa (ou sair
          dele)?{" "}
          {isLoggedIn ? (
            <>Clique na sua foto, no alto da página, e use o interruptor “Minha cidade no mapa”</>
          ) : (
            <>
              <Link to="/entrar?voltar=/peregrinos">Entre na sua conta</Link> e use o interruptor “Minha
              cidade no mapa”, no menu da sua foto
            </>
          )}
          .
        </div>
      </main>
    </>
  );
};

export default Peregrinos;
