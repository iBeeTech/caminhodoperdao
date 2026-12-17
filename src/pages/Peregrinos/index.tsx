import React from "react";
import { Link } from "react-router-dom";
import { Header } from "../../components";
import { theme } from "../../styles/theme";
import { useUserSession } from "../../utils/auth/useUserSession";
import { MapPerson, MapPoint, PilgrimMap, fetchPilgrimMap, pointKey } from "./api";
import { demoPilgrimMap, isDemoRequested } from "./demo";
import MapProfileConsent from "./MapProfileConsent";
import PersonCard, { Avatar, initials } from "./PersonCard";

/**
 * `/peregrinos` — de onde vêm os peregrinos (bloco 6 do Planning.md).
 *
 * Duas camadas, com consentimentos diferentes:
 * - quem marcou o mapa conta no ponto da cidade, sem nome nem foto (042);
 * - quem aceitou o texto novo (044) aparece com foto, nome curto e medalhas.
 *   Ao tocar na foto, abre o cartão com o nome e as medalhas.
 *
 * O ponto é sempre o centro da cidade, nunca o endereço. Com `?demo=1`,
 * no preview do Cloudflare, a página usa dados simulados (ver demo.ts).
 *
 * O Leaflet vem de CDN, sob demanda, só nesta rota (com SRI): a landing não
 * paga pelo peso do mapa, e o projeto não ganha dependência nova. Se o CDN
 * falhar, a lista por cidade abaixo do mapa continua mostrando tudo.
 */

const c = theme.colors;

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
  demo: {
    margin: "0 0 16px",
    padding: "10px 14px",
    borderRadius: theme.radius.md,
    background: c.warning,
    color: c.warningText,
    fontWeight: 700,
    fontSize: 14,
  },
  panel: {
    marginTop: 16,
    padding: "14px 16px",
    borderRadius: theme.radius.lg,
    border: `1px solid ${c.border}`,
    background: c.surface,
  },
  panelTitle: { margin: "0 0 10px", fontSize: 18, color: c.primary },
  faces: { display: "flex", flexWrap: "wrap", gap: 12, margin: 0, padding: 0, listStyle: "none" },
  face: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 4,
    width: 76,
    background: "transparent",
    border: "none",
    cursor: "pointer",
    padding: 0,
    fontSize: 12,
    color: c.text,
    textAlign: "center",
  },
  more: { margin: "10px 0 0", fontSize: 13, color: c.muted },
  linkButton: {
    background: "transparent",
    border: "none",
    padding: 0,
    color: c.secondary,
    textDecoration: "underline",
    cursor: "pointer",
    fontSize: 14,
  },
};

function plural(n: number, um: string, varios: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
}

function describe(p: MapPoint): string {
  const onde = p.approximate ? `outras cidades de ${p.state}` : `${p.city}/${p.state}`;
  return `${plural(p.count, "peregrino", "peregrinos")} de ${onde}`;
}

function placeName(p: MapPoint): string {
  return p.approximate ? `Outras cidades (${p.state})` : `${p.city}/${p.state}`;
}

function esc(texto: string): string {
  return texto.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
}

const FACE = 38;

/** O ícone de uma cidade com fotos: até 3 rostos sobrepostos e o total. */
function facesIconHtml(people: MapPerson[], total: number): string {
  const mostrar = people.slice(0, 3);
  const rostos = mostrar
    .map((p, i) => {
      const estilo =
        `width:${FACE}px;height:${FACE}px;border-radius:50%;border:3px solid ${c.gold};` +
        `box-sizing:border-box;box-shadow:0 2px 6px rgba(0,0,0,.35);margin-left:${i ? -14 : 0}px;` +
        `background:${c.secondary};flex-shrink:0;`;
      return p.photoUrl
        ? `<img src="${esc(p.photoUrl)}" alt="" style="${estilo}object-fit:cover;" />`
        : `<span style="${estilo}display:inline-flex;align-items:center;justify-content:center;` +
            `color:#fff;font:700 14px/1 sans-serif;">${esc(initials(p.name))}</span>`;
    })
    .join("");
  const extra = total - mostrar.length;
  const selo =
    extra > 0
      ? `<span style="margin-left:-8px;align-self:flex-end;background:${c.primary};color:#fff;` +
        `border-radius:999px;padding:2px 7px;font:700 12px/1.4 sans-serif;border:2px solid #fff;">+${extra}</span>`
      : "";
  return `<div style="display:flex;align-items:center;cursor:pointer;">${rostos}${selo}</div>`;
}

const Peregrinos: React.FC = () => {
  const demo = React.useMemo(() => isDemoRequested(window.location.search, window.location.hostname), []);
  const [data, setData] = React.useState<PilgrimMap | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [mapFailed, setMapFailed] = React.useState(false);
  const [cidadeAberta, setCidadeAberta] = React.useState<string | null>(null);
  const [pessoaAberta, setPessoaAberta] = React.useState<MapPerson | null>(null);
  const mapRef = React.useRef<HTMLDivElement>(null);
  const painelRef = React.useRef<HTMLDivElement>(null);
  // O mesmo critério do cabeçalho: token vencido não conta como logado, senão
  // o texto mandaria clicar numa foto que o cabeçalho não mostra.
  const { isLoggedIn } = useUserSession();

  const carregar = React.useCallback(
    (fresh = false) => {
      if (demo) {
        setData(demoPilgrimMap());
        return () => undefined;
      }
      let active = true;
      fetchPilgrimMap(fresh)
        .then(json => active && setData(json))
        .catch(() => active && setError("Não foi possível carregar o mapa agora."));
      return () => {
        active = false;
      };
    },
    [demo]
  );

  React.useEffect(() => carregar(), [carregar]);

  const pessoasPorCidade = React.useMemo(() => {
    const mapa = new Map<string, MapPerson[]>();
    for (const p of data?.people ?? []) {
      const lista = mapa.get(p.pointKey) ?? [];
      lista.push(p);
      mapa.set(p.pointKey, lista);
    }
    return mapa;
  }, [data]);

  const abrirCidade = React.useCallback(
    (chave: string) => {
      const pessoas = pessoasPorCidade.get(chave) ?? [];
      setCidadeAberta(chave);
      // Uma pessoa só na cidade: tocar no rosto já abre o cartão dela.
      setPessoaAberta(pessoas.length === 1 ? pessoas[0] : null);
      window.setTimeout(() => painelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
    },
    [pessoasPorCidade]
  );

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
          const chave = pointKey(p);
          const pessoas = pessoasPorCidade.get(chave) ?? [];
          if (pessoas.length > 0) {
            const mostrados = Math.min(3, pessoas.length);
            const largura = FACE + (mostrados - 1) * (FACE - 14) + (p.count > mostrados ? 34 : 0);
            L.marker([p.lat, p.lng], {
              icon: L.divIcon({
                className: "",
                html: facesIconHtml(pessoas, p.count),
                iconSize: [largura, FACE],
                iconAnchor: [largura / 2, FACE / 2],
              }),
              title: describe(p),
              keyboard: true,
            })
              .on("click", () => abrirCidade(chave))
              .addTo(map);
          } else {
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
          }
          bounds.push([p.lat, p.lng]);
        }
        if (bounds.length > 1) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 7 });
        else map.setView(bounds[0], 7);
      })
      .catch(() => !cancelled && setMapFailed(true));

    return () => {
      cancelled = true;
      if (map) map.remove();
    };
  }, [data, pessoasPorCidade, abrirCidade]);

  const pontoAberto = data?.points.find(p => pointKey(p) === cidadeAberta) ?? null;
  const pessoasAbertas = cidadeAberta ? pessoasPorCidade.get(cidadeAberta) ?? [] : [];

  return (
    <>
      <Header />
      <main style={s.page}>
        <h1 style={s.title}>De onde vêm os peregrinos</h1>
        <p style={s.lead}>
          O Caminho do Perdão reúne gente de muitas cidades. Cada ponto é uma cidade. Toque numa foto para
          ver o nome e as medalhas do peregrino.
        </p>

        {demo && <p style={s.demo}>Dados simulados: estas pessoas não existem. É só para ver como fica.</p>}
        {isLoggedIn && !demo && <MapProfileConsent onChanged={() => carregar(true)} />}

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
                  <div ref={mapRef} style={s.map} role="region" aria-label="Mapa das cidades dos peregrinos" />
                )}
                {mapFailed && <p style={s.error}>O mapa não carregou, mas a lista abaixo mostra todas as cidades.</p>}

                <div ref={painelRef}>
                  {pontoAberto && pessoasAbertas.length > 0 && (
                    <section style={s.panel} aria-label={`Peregrinos de ${placeName(pontoAberto)}`}>
                      <h2 style={s.panelTitle}>
                        {placeName(pontoAberto)}: {plural(pontoAberto.count, "peregrino", "peregrinos")}
                      </h2>
                      <ul style={s.faces}>
                        {pessoasAbertas.map(p => (
                          <li key={p.id}>
                            <button
                              type="button"
                              style={s.face}
                              onClick={() => setPessoaAberta(p)}
                              aria-label={`Ver ${p.name}`}
                            >
                              <Avatar person={p} size={56} />
                              <span>{p.name}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      {pontoAberto.count > pessoasAbertas.length && (
                        <p style={s.more}>
                          E mais {plural(pontoAberto.count - pessoasAbertas.length, "peregrino", "peregrinos")} nesta
                          cidade, sem foto no mapa.
                        </p>
                      )}
                      {pessoaAberta && <PersonCard person={pessoaAberta} onClose={() => setPessoaAberta(null)} />}
                    </section>
                  )}
                </div>

                <ul style={s.list} aria-label="Peregrinos por cidade">
                  {data.points.map(p => {
                    const chave = pointKey(p);
                    const comFoto = pessoasPorCidade.get(chave)?.length ?? 0;
                    return (
                      <li key={chave} style={s.item}>
                        <strong>{placeName(p)}</strong>: {plural(p.count, "peregrino", "peregrinos")}
                        {comFoto > 0 && (
                          <>
                            {" "}
                            <button type="button" style={s.linkButton} onClick={() => abrirCidade(chave)}>
                              ver quem
                            </button>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        )}

        <div style={s.privacy}>
          <strong>Sua privacidade.</strong> Só aparece aqui quem escolheu aparecer. Quem escolheu só a
          contagem entra no número da cidade, sem nome nem foto. Quem aceitou aparecer com foto mostra a foto
          do perfil, o primeiro nome e o último sobrenome e as medalhas, que vêm dos anos de caminhada que
          cada um declarou. E-mail, telefone, CPF e endereço nunca aparecem, e o ponto fica no centro da
          cidade.{" "}
          {isLoggedIn ? (
            <>
              Para entrar só na contagem ou sair do mapa, clique na sua foto, no alto da página, e use o
              interruptor “Minha cidade no mapa”. Para aparecer com foto, use o quadro no alto desta página.
            </>
          ) : (
            <>
              Quer entrar no mapa? <Link to="/entrar?voltar=/peregrinos">Entre na sua conta</Link>.
            </>
          )}
        </div>
      </main>
    </>
  );
};

export default Peregrinos;
