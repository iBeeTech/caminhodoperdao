import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import AuthNotice from "../AuthNotice";
import { formatCheckinTime, formatName, inc, shortEmail } from "../Inscritos/format";
import { getAdminEmailFromToken } from "../../../utils/auth/superAdmin";
import { parseCheckinToken } from "../../../utils/checkin/qrToken";

/**
 * Leitor de QR code do credenciamento (/admin/credenciamento/qr).
 *
 * Feito para a 1ª Caminhada Quaresmal (06/03/2027): credenciamento às 23h no
 * Mosteiro de Claraval, até 130 pessoas chegando juntas, sinal de celular fraco.
 * O desenho segue o Planning.md, bloco 4:
 *
 * - **Ler = credenciar.** A câmera fica aberta e cada QR lido já dá a baixa e
 *   mostra o resultado grande, em cor: verde (credenciado), amarelo (já tinha
 *   sido), vermelho (não pode). Um toque a menos por pessoa, vezes 130.
 * - **Sem sinal, a portaria não para.** Ao abrir, a tela guarda no celular a
 *   lista da caminhada (nome, situação e o token do QR — sem CPF nem dados de
 *   saúde). Se a internet cair, a leitura é conferida contra essa lista e a
 *   baixa vai para uma fila no aparelho, enviada sozinha quando o sinal volta,
 *   com a hora real da leitura.
 * - **Dois celulares, a mesma pessoa:** quem decide é o banco (UPDATE
 *   condicional). Leituras feitas sem sinal que esbarram numa baixa de outro
 *   voluntário aparecem em "Conflitos", com quem credenciou antes.
 * - **Plano B** quando o QR não lê: busca por nome (funciona sem sinal) e por
 *   CPF (precisa de sinal: o CPF não fica guardado no celular).
 *
 * ⚠️ Abra esta tela ANTES de chegar ao mosteiro, com sinal, e não recarregue a
 * página lá dentro: o site não funciona offline do zero — o que funciona offline
 * é esta tela já aberta.
 */

const CACHE_KEY = "credenciamento_lista_v1";
const QUEUE_KEY = "credenciamento_fila_v1";
const CONFLICTS_KEY = "credenciamento_conflitos_v1";
/**
 * Mesmo QR na frente da câmera não conta duas vezes dentro deste intervalo.
 * Maior que RESULT_TIMEOUT_MS de propósito: enquanto o verde está na tela, o QR
 * que continua na frente da câmera não pode virar um amarelo "já credenciado".
 */
const SAME_CODE_COOLDOWN_MS = 10_000;
const SCAN_INTERVAL_MS = 180;
/** Sinal fraco: mais que isto esperando o servidor vira leitura offline. */
const REQUEST_TIMEOUT_MS = 7_000;
const SYNC_INTERVAL_MS = 15_000;
const RESULT_TIMEOUT_MS = 7_000;
const MAX_NAME_RESULTS = 8;
/**
 * Lista guardada mais velha que isto não serve para credenciar sem sinal: pode
 * ser de outra caminhada (o celular que foi usado em agosto e volta na
 * Quaresma). Uma noite de evento cabe com folga.
 */
const STALE_LIST_MS = 36 * 60 * 60 * 1000;

const WALK_LABEL: Record<string, string> = {
  quaresma: "Caminhada Quaresmal",
  agosto: "Caminho do Perdão",
  advento: "Caminhada do Advento",
};

interface CachedPerson {
  id: string;
  token: string | null;
  name: string;
  status: string;
  checked_in_at: string | null;
  checked_in_by: string | null;
  is_staff: number;
  sleep_at_monastery: number;
}

interface ListCache {
  savedAt: number;
  edition: { year: number; walk: string } | null;
  people: CachedPerson[];
}

interface QueueItem {
  token: string;
  /** Epoch ms da leitura. */
  at: number;
  name: string;
  /**
   * E-mail de quem leu. O servidor assina a baixa com o login de quem ENVIA a
   * fila; se outra pessoa entrar no mesmo celular, a fila dela fica retida até
   * a pessoa confirmar que a baixa sai no nome dela.
   */
  by: string | null;
}

interface Conflict {
  name: string;
  text: string;
}

/** Cartão devolvido pelo servidor (ver cardView em functions/api/admin/checkin.ts). */
interface ServerCard {
  id: string;
  name: string;
  status: string;
  checked_in_at: string | null;
  checked_in_by: string | null;
  event_year: number | null;
  walk: string | null;
  is_staff: number;
  sleep_at_monastery: number;
  allergy_medication_details: string | null;
  dietary_restriction_details: string | null;
}

type ResultKind = "ok" | "warn" | "error" | "info";

interface ResultView {
  kind: ResultKind;
  title: string;
  detail?: string;
  card?: ServerCard | null;
  /** Pessoa encontrada mas ainda não credenciada (QR aberto pela câmera comum, CPF). */
  pending?: { token: string | null; id: string; name: string } | null;
  /** Dá para desfazer (baixa feita agora, com sinal). */
  undoId?: string | null;
}

// ---------------------------------------------------------------------------
// Armazenamento no aparelho
// ---------------------------------------------------------------------------

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Armazenamento cheio ou bloqueado (aba anônima): segue só em memória.
  }
}

/** UTC no formato do SQLite, para a baixa local ficar igual à do servidor. */
const sqliteNow = (ms: number): string => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

// ---------------------------------------------------------------------------
// Câmera
// ---------------------------------------------------------------------------

interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}
interface BarcodeDetectorCtor {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}
type JsQr = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { inversionAttempts?: "dontInvert" | "onlyInvert" | "attemptBoth" | "invertFirst" }
) => { data: string } | null;

/**
 * Leitor nativo (BarcodeDetector, Chrome do Android) quando existe; senão a
 * jsqr, baixada só aqui (import dinâmico), que funciona também no iPhone.
 */
async function createDecoder(): Promise<(video: HTMLVideoElement) => Promise<string | null>> {
  const Native = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (Native) {
    try {
      const formats = Native.getSupportedFormats ? await Native.getSupportedFormats() : ["qr_code"];
      if (formats.includes("qr_code")) {
        const detector = new Native({ formats: ["qr_code"] });
        return async (video) => {
          const found = await detector.detect(video);
          return found[0]?.rawValue ?? null;
        };
      }
    } catch {
      // cai para a jsqr
    }
  }

  const mod = await import("jsqr");
  const jsQR = ((mod as unknown as { default?: JsQr }).default ?? mod) as unknown as JsQr;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true } as CanvasRenderingContext2DSettings);
  return async (video) => {
    if (!ctx || !video.videoWidth) return null;
    // Reduz o quadro: 640px sobra para um QR na tela de celular e deixa a
    // leitura rápida em aparelho simples.
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}

// ---------------------------------------------------------------------------
// Estilos (mesmo padrão inline da tela de credenciamento)
// ---------------------------------------------------------------------------

const s: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720, margin: "0 auto", padding: "1rem", fontFamily: "sans-serif" },
  header: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  title: { fontSize: "1.4rem", margin: "0 0 0.4rem" },
  link: { fontSize: "0.9rem", fontWeight: 700, color: "#1d4ed8" },
  statusRow: { display: "flex", gap: 6, flexWrap: "wrap", margin: "0 0 0.8rem" },
  chip: {
    display: "inline-flex", alignItems: "baseline", gap: 4, padding: "0.3rem 0.6rem",
    borderRadius: 999, border: "1px solid", fontWeight: 700, fontSize: "0.75rem",
  },
  videoBox: {
    position: "relative", width: "100%", aspectRatio: "1 / 1", maxHeight: "60vh",
    background: "#111827", borderRadius: 14, overflow: "hidden",
  },
  video: { width: "100%", height: "100%", objectFit: "cover", display: "block" },
  frame: {
    position: "absolute", inset: "18%", border: "3px solid rgba(255,255,255,0.85)",
    borderRadius: 16, pointerEvents: "none",
  },
  bigBtn: {
    width: "100%", minHeight: 56, borderRadius: 12, border: "none", background: "#15803d",
    color: "#fff", fontWeight: 800, fontSize: "1.05rem", cursor: "pointer", margin: "0.6rem 0",
  },
  secondaryBtn: {
    minHeight: 44, padding: "0 0.9rem", borderRadius: 10, border: "1px solid #d1d5db",
    background: "#fff", color: "#111827", fontWeight: 700, fontSize: "0.9rem", cursor: "pointer",
  },
  blueBtn: {
    minHeight: 44, padding: "0 0.9rem", borderRadius: 10, border: "none", background: "#1d4ed8",
    color: "#fff", fontWeight: 800, fontSize: "0.9rem", cursor: "pointer",
  },
  result: {
    margin: "0.8rem 0", padding: "1rem", borderRadius: 14, border: "2px solid",
    display: "flex", flexDirection: "column", gap: 8,
  },
  resultTitle: { fontSize: "1.25rem", fontWeight: 900, margin: 0, overflowWrap: "anywhere" },
  resultDetail: { fontSize: "0.95rem", fontWeight: 600, margin: 0 },
  alertMed: {
    fontSize: "0.9rem", fontWeight: 700, color: "#b91c1c", background: "#fef2f2",
    border: "1px solid #fecaca", borderRadius: 8, padding: "0.45rem 0.6rem", overflowWrap: "anywhere",
  },
  alertRestr: {
    fontSize: "0.9rem", fontWeight: 700, color: "#92400e", background: "#fffbeb",
    border: "1px solid #fde68a", borderRadius: 8, padding: "0.45rem 0.6rem", overflowWrap: "anywhere",
  },
  section: { marginTop: "1.2rem", borderTop: "1px solid #e5e7eb", paddingTop: "0.9rem" },
  sectionTitle: { fontSize: "1.05rem", margin: "0 0 0.5rem" },
  input: {
    width: "100%", boxSizing: "border-box", padding: "0.8rem 0.9rem", borderRadius: 10,
    border: "1px solid #d1d5db", fontSize: "1.05rem",
  },
  personRow: {
    display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
    padding: "0.55rem 0", borderBottom: "1px solid #f3f4f6",
  },
  muted: { color: "#6b7280", fontSize: "0.85rem", margin: "0.4rem 0" },
  conflict: {
    fontSize: "0.85rem", color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a",
    borderRadius: 8, padding: "0.45rem 0.6rem", margin: "0.3rem 0",
  },
};

const RESULT_STYLE: Record<ResultKind, React.CSSProperties> = {
  ok: { color: "#14532d", background: "#f0fdf4", borderColor: "#22c55e" },
  warn: { color: "#92400e", background: "#fffbeb", borderColor: "#f59e0b" },
  error: { color: "#7f1d1d", background: "#fef2f2", borderColor: "#ef4444" },
  info: { color: "#1e3a8a", background: "#eff6ff", borderColor: "#60a5fa" },
};

const chipStyle = (color: string, bg: string, border: string): React.CSSProperties => ({
  ...s.chip, color, background: bg, borderColor: border,
});

/** Vibração curta para quem está olhando para a pessoa, não para a tela. */
function buzz(kind: ResultKind) {
  if (!("vibrate" in navigator)) return;
  navigator.vibrate(kind === "ok" ? 80 : [120, 80, 120]);
}

// ---------------------------------------------------------------------------
// Tela
// ---------------------------------------------------------------------------

const LeitorCredenciamento: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const authToken = React.useMemo(() => localStorage.getItem("admin_jwt"), []);
  const myEmail = React.useMemo(() => getAdminEmailFromToken(), []);

  const [cache, setCache] = React.useState<ListCache | null>(() => readJson<ListCache | null>(CACHE_KEY, null));
  const [queue, setQueue] = React.useState<QueueItem[]>(() => readJson<QueueItem[]>(QUEUE_KEY, []));
  const [conflicts, setConflicts] = React.useState<Conflict[]>(() => readJson<Conflict[]>(CONFLICTS_KEY, []));
  const [online, setOnline] = React.useState<boolean>(() => navigator.onLine);
  const [loadingList, setLoadingList] = React.useState(false);
  const [listError, setListError] = React.useState<string | null>(null);
  const [authError, setAuthError] = React.useState(!authToken);
  const [result, setResult] = React.useState<ResultView | null>(null);
  const [cameraOn, setCameraOn] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  // Refs: o laço da câmera roda fora do ciclo do React e precisa sempre do
  // estado mais novo, não do que existia quando a câmera abriu.
  const cacheRef = React.useRef(cache);
  const queueRef = React.useRef(queue);
  cacheRef.current = cache;
  queueRef.current = queue;
  const busyRef = React.useRef(false);
  const lastCodeRef = React.useRef<{ token: string; at: number } | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const syncingRef = React.useRef(false);
  /** Liga por um envio: manda também as leituras feitas por outro login. */
  const sendOthersRef = React.useRef(false);
  const [heldCount, setHeldCount] = React.useState(0);

  const saveCache = React.useCallback((next: ListCache | null) => {
    cacheRef.current = next;
    setCache(next);
    if (next) writeJson(CACHE_KEY, next);
    else localStorage.removeItem(CACHE_KEY);
  }, []);

  const saveQueue = React.useCallback((next: QueueItem[]) => {
    queueRef.current = next;
    setQueue(next);
    writeJson(QUEUE_KEY, next);
  }, []);

  const addConflicts = React.useCallback((items: Conflict[]) => {
    if (!items.length) return;
    setConflicts((prev) => {
      const next = [...items, ...prev].slice(0, 50);
      writeJson(CONFLICTS_KEY, next);
      return next;
    });
  }, []);

  /** Atualiza (ou acrescenta) a pessoa na lista guardada com o que o servidor disse. */
  const patchPerson = React.useCallback(
    (card: ServerCard, token: string | null) => {
      const current = cacheRef.current;
      if (!current) return;
      let found = false;
      const people = current.people.map((p) => {
        if (p.id !== card.id) return p;
        found = true;
        return {
          ...p,
          status: card.status,
          checked_in_at: card.checked_in_at,
          checked_in_by: card.checked_in_by,
          token: p.token ?? token,
        };
      });
      if (!found && current.edition && card.event_year === current.edition.year && card.walk === current.edition.walk) {
        people.push({
          id: card.id, token, name: card.name, status: card.status,
          checked_in_at: card.checked_in_at, checked_in_by: card.checked_in_by,
          is_staff: card.is_staff, sleep_at_monastery: card.sleep_at_monastery,
        });
      }
      saveCache({ ...current, people });
    },
    [saveCache]
  );

  /** Desfaz a baixa que o celular marcou sozinho (sem sinal) para este QR. */
  const revertLocal = React.useCallback(
    (token: string) => {
      const current = cacheRef.current;
      if (!current) return;
      saveCache({
        ...current,
        people: current.people.map((p) =>
          p.token === token ? { ...p, checked_in_at: null, checked_in_by: null } : p
        ),
      });
    },
    [saveCache]
  );

  const authHeaders = React.useMemo(
    () => ({ "Content-Type": "application/json", Authorization: `Bearer ${authToken ?? ""}` }),
    [authToken]
  );

  /** fetch com prazo: no sinal fraco, ficar esperando é pior que cair no modo offline. */
  const timedFetch = React.useCallback(async (url: string, init?: RequestInit): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }, []);

  // --- Lista da caminhada -------------------------------------------------

  const loadList = React.useCallback(async () => {
    if (!authToken) return;
    setLoadingList(true);
    setListError(null);
    try {
      const res = await timedFetch(`/api/admin/registrations?current=1&t=${Date.now()}`, {
        headers: authHeaders,
      });
      if (res.status === 401 || res.status === 403) {
        setAuthError(true);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as {
        edition?: { year: number; walk: string };
        registrations?: Array<CachedPerson & { checkin_token?: string | null }>;
      };
      // Só o necessário para conferir um QR sem sinal. CPF, telefone, endereço
      // e dados de saúde ficam fora do aparelho.
      const pending = new Set(queueRef.current.map((q) => q.token));
      const people: CachedPerson[] = (data.registrations ?? []).map((r) => {
        const token = r.checkin_token ?? null;
        const queued = token !== null && pending.has(token) && !r.checked_in_at;
        return {
          id: r.id,
          token,
          name: r.name,
          status: r.status,
          checked_in_at: queued ? sqliteNow(Date.now()) : r.checked_in_at,
          checked_in_by: queued ? myEmail : r.checked_in_by,
          is_staff: r.is_staff,
          sleep_at_monastery: r.sleep_at_monastery,
        };
      });
      saveCache({ savedAt: Date.now(), edition: data.edition ?? null, people });
    } catch {
      setListError("Não foi possível atualizar a lista agora. Seguimos com a lista guardada.");
    } finally {
      setLoadingList(false);
    }
  }, [authToken, authHeaders, myEmail, saveCache, timedFetch]);

  // --- Envio da fila offline ----------------------------------------------

  const syncQueue = React.useCallback(async () => {
    if (!authToken || syncingRef.current || queueRef.current.length === 0) return;
    syncingRef.current = true;
    const newConflicts: Conflict[] = [];
    let held = 0;
    try {
      for (const item of [...queueRef.current]) {
        // Leitura de outra pessoa: só sai no nome de quem está logado se ela
        // confirmar (botão na tela). Fila antiga sem `by` vale como de quem está.
        if (item.by && item.by !== myEmail && !sendOthersRef.current) {
          held += 1;
          continue;
        }
        let res: Response;
        try {
          res = await timedFetch("/api/admin/checkin", {
            method: "POST",
            headers: authHeaders,
            body: JSON.stringify({ token: item.token, at: item.at }),
          });
        } catch {
          break; // ainda sem sinal: tenta de novo depois
        }
        if (res.status === 401 || res.status === 403) {
          setAuthError(true);
          break; // a fila fica guardada até alguém entrar de novo
        }
        const data = (await res.json().catch(() => ({}))) as { error?: string; registration?: ServerCard | null };
        const name = formatName(data.registration?.name ?? item.name);
        if (res.ok) {
          // enviado
        } else if (data.error === "already_checked_in") {
          const by = (data.registration?.checked_in_by ?? "").toLowerCase();
          if (by && by !== myEmail) {
            newConflicts.push({
              name,
              text: `já tinha sido credenciado por ${shortEmail(by)} às ${formatCheckinTime(
                data.registration?.checked_in_at ?? null
              )}. Vale a baixa dele.`,
            });
          }
        } else if (res.status >= 500) {
          break; // erro do servidor: não descarta, tenta de novo
        } else {
          newConflicts.push({
            name,
            text:
              data.error === "not_paid"
                ? "a inscrição não está paga no servidor. Baixa NÃO registrada."
                : data.error === "other_edition"
                ? "o QR é de outra caminhada. Baixa NÃO registrada."
                : "a inscrição não foi encontrada no servidor. Baixa NÃO registrada.",
          });
        }
        if (data.registration) {
          patchPerson(data.registration, item.token);
        } else if (!res.ok) {
          // Sem cartão na resposta (QR que não existe mais, ex.: token trocado
          // numa transferência): desfaz a baixa que o celular tinha marcado.
          revertLocal(item.token);
        }
        saveQueue(queueRef.current.filter((q) => q.token !== item.token));
      }
    } finally {
      syncingRef.current = false;
      sendOthersRef.current = false;
      setHeldCount(held);
      addConflicts(newConflicts);
      // Conflito = o celular estava errado sobre alguém: relê a lista do banco.
      if (newConflicts.length > 0) void loadList();
    }
  }, [authToken, authHeaders, myEmail, addConflicts, patchPerson, revertLocal, saveQueue, timedFetch, loadList]);

  React.useEffect(() => {
    void loadList();
  }, [loadList]);

  React.useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      void syncQueue();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    const id = setInterval(() => void syncQueue(), SYNC_INTERVAL_MS);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      clearInterval(id);
    };
  }, [syncQueue]);

  React.useEffect(() => {
    if (!result || result.pending) return;
    const id = setTimeout(() => setResult(null), RESULT_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [result]);

  // --- Baixa -------------------------------------------------------------

  const showResult = React.useCallback((view: ResultView) => {
    setResult(view);
    buzz(view.kind);
  }, []);

  /** Sem sinal: confere contra a lista guardada e põe na fila. */
  const offlineCheckIn = React.useCallback(
    (token: string) => {
      const current = cacheRef.current;
      setOnline(false);
      if (!current) {
        showResult({
          kind: "error",
          title: "Sem sinal e sem lista guardada",
          detail: "Não dá para conferir este QR agora. Anote o nome e credencie quando o sinal voltar.",
        });
        return;
      }
      if (Date.now() - current.savedAt > STALE_LIST_MS) {
        showResult({
          kind: "error",
          title: "Sem sinal e com lista antiga",
          detail: `A lista guardada é de ${new Date(current.savedAt).toLocaleDateString("pt-BR")} e pode ser de outra caminhada. Atualize a lista com sinal antes de credenciar sem internet.`,
        });
        return;
      }
      const person = current.people.find((p) => p.token === token);
      if (!person) {
        showResult({
          kind: "error",
          title: "QR não está na lista guardada",
          detail: `Lista salva às ${new Date(current.savedAt).toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
          })}. Pode ser uma inscrição mais nova: confira pelo nome quando o sinal voltar.`,
        });
        return;
      }
      if (person.status !== "PAID") {
        showResult({
          kind: "error",
          title: formatName(person.name),
          detail: "Inscrição NÃO está paga (pela lista guardada). Não credenciar.",
        });
        return;
      }
      const queued = queueRef.current.some((q) => q.token === token);
      if (person.checked_in_at || queued) {
        showResult({
          kind: "warn",
          title: formatName(person.name),
          detail: `JÁ credenciado${
            person.checked_in_by ? ` por ${shortEmail(person.checked_in_by)}` : ""
          }${person.checked_in_at ? ` às ${formatCheckinTime(person.checked_in_at)}` : ""}. Nada foi alterado.`,
        });
        return;
      }
      const at = Date.now();
      saveQueue([...queueRef.current, { token, at, name: person.name, by: myEmail }]);
      saveCache({
        ...current,
        people: current.people.map((p) =>
          p.token === token ? { ...p, checked_in_at: sqliteNow(at), checked_in_by: myEmail } : p
        ),
      });
      showResult({
        kind: "ok",
        title: `✅ ${formatName(person.name)}`,
        detail: "Credenciado SEM SINAL. A baixa será enviada sozinha quando a internet voltar.",
      });
    },
    [myEmail, saveCache, saveQueue, showResult]
  );

  /** Resposta do servidor para uma baixa (QR ou nome) virando o cartão da tela. */
  const applyServer = React.useCallback(
    (res: Response, data: { error?: string; registration?: ServerCard | null }, token: string | null) => {
      const card = data.registration ?? null;
      if (card) patchPerson(card, token);
      const name = card ? formatName(card.name) : "";
      if (res.ok && card) {
        showResult({ kind: "ok", title: `✅ ${name}`, detail: "Credenciado.", card, undoId: card.id });
      } else if (data.error === "already_checked_in" && card) {
        showResult({
          kind: "warn",
          title: name,
          detail: `JÁ credenciado por ${shortEmail(card.checked_in_by)} às ${formatCheckinTime(
            card.checked_in_at
          )}. Nada foi alterado.`,
          card,
        });
      } else if (data.error === "not_paid" && card) {
        showResult({ kind: "error", title: name, detail: "Inscrição NÃO está paga. Não credenciar.", card });
      } else if (data.error === "other_edition" && card) {
        showResult({
          kind: "error",
          title: name,
          detail: `Este QR é de outra caminhada (${WALK_LABEL[card.walk ?? ""] ?? card.walk} ${
            card.event_year ?? ""
          }). Não vale para esta.`,
        });
      } else if (res.status === 404) {
        showResult({ kind: "error", title: "QR não encontrado", detail: "Este código não é de nenhuma inscrição." });
      } else {
        showResult({ kind: "error", title: "Não foi possível registrar", detail: "Tente de novo." });
      }
    },
    [patchPerson, showResult]
  );

  const checkInToken = React.useCallback(
    async (token: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        let res: Response;
        try {
          res = await timedFetch("/api/admin/checkin", {
            method: "POST",
            headers: authHeaders,
            body: JSON.stringify({ token }),
          });
        } catch {
          // Sem resposta (sem sinal ou demorou demais). Se o pedido chegou ao
          // servidor mesmo assim, a fila vai receber "já credenciado por você"
          // depois — e isso não vira conflito.
          offlineCheckIn(token);
          return;
        }
        if (res.status === 401 || res.status === 403) {
          setAuthError(true);
          return;
        }
        setOnline(true);
        const data = (await res.json().catch(() => ({}))) as { error?: string; registration?: ServerCard | null };
        applyServer(res, data, token);
        void syncQueue();
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [authHeaders, applyServer, offlineCheckIn, syncQueue, timedFetch]
  );

  /** Baixa pelo id (busca por CPF, quando a pessoa não está na lista guardada). */
  const checkInId = React.useCallback(
    async (id: string, name: string) => {
      setBusy(true);
      try {
        const res = await timedFetch("/api/admin/checkin", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ id, checkIn: true }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          checked_in_at?: string | null;
          checked_in_by?: string | null;
        };
        if (res.ok) {
          showResult({ kind: "ok", title: `✅ ${formatName(name)}`, detail: "Credenciado.", undoId: id });
        } else if (data.error === "already_checked_in") {
          showResult({
            kind: "warn",
            title: formatName(name),
            detail: `JÁ credenciado por ${shortEmail(data.checked_in_by)} às ${formatCheckinTime(
              data.checked_in_at ?? null
            )}. Nada foi alterado.`,
          });
        } else if (data.error === "not_paid") {
          showResult({ kind: "error", title: formatName(name), detail: "Inscrição NÃO está paga. Não credenciar." });
        } else if (data.error === "other_edition") {
          showResult({ kind: "error", title: formatName(name), detail: "Inscrição de outra caminhada. Não vale para esta." });
        } else {
          showResult({ kind: "error", title: "Não foi possível registrar", detail: "Tente de novo." });
        }
        void loadList();
      } catch {
        showResult({
          kind: "error",
          title: "Sem sinal",
          detail: "A baixa NÃO foi registrada. Use a busca por nome, que funciona sem sinal.",
        });
      } finally {
        setBusy(false);
      }
    },
    [authHeaders, loadList, showResult, timedFetch]
  );

  const undo = React.useCallback(
    async (id: string, name: string) => {
      if (!window.confirm(`Desfazer o credenciamento de ${formatName(name)}?`)) return;
      try {
        const res = await timedFetch("/api/admin/checkin", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ id, checkIn: false }),
        });
        showResult(
          res.ok
            ? { kind: "info", title: `↩️ ${formatName(name)}`, detail: "Credenciamento desfeito." }
            : { kind: "error", title: "Não foi possível desfazer", detail: "Tente pela lista de credenciamento." }
        );
        void loadList();
      } catch {
        showResult({ kind: "error", title: "Sem sinal", detail: "Não deu para desfazer agora." });
      }
    },
    [authHeaders, loadList, showResult, timedFetch]
  );

  // --- Leitura pela câmera -------------------------------------------------

  const handleDecoded = React.useCallback(
    (text: string) => {
      const token = parseCheckinToken(text);
      const now = Date.now();
      const last = lastCodeRef.current;
      const key = token ?? `x:${text}`;
      if (last && last.token === key && now - last.at < SAME_CODE_COOLDOWN_MS) return;
      lastCodeRef.current = { token: key, at: now };
      if (!token) {
        showResult({
          kind: "error",
          title: "Este QR não é de credenciamento",
          detail: "Peça o QR que aparece no Meu Caminho, na inscrição paga.",
        });
        return;
      }
      void checkInToken(token);
    },
    [checkInToken, showResult]
  );

  const stopCamera = React.useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  React.useEffect(() => stopCamera, [stopCamera]);

  const startCamera = React.useCallback(async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOn(true);
    } catch {
      setCameraError(
        "Não foi possível abrir a câmera. Libere o acesso à câmera para este site nas configurações do navegador, ou use a busca por nome abaixo."
      );
    }
  }, []);

  // Liga o vídeo e o laço de leitura quando a câmera abre.
  React.useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);

    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    void createDecoder().then((decode) => {
      const tick = async () => {
        if (stopped) return;
        if (!busyRef.current && video.readyState >= 2) {
          try {
            const text = await decode(video);
            if (text && !stopped) handleDecoded(text);
          } catch {
            // quadro ruim: segue para o próximo
          }
        }
        timer = setTimeout(tick, SCAN_INTERVAL_MS);
      };
      void tick();
    });
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [cameraOn, handleDecoded]);

  // --- QR aberto pela câmera comum do celular (?t=...) ---------------------
  // Abrir um link nunca credencia sozinho: mostra a pessoa e a baixa fica num botão.
  const linkToken = params.get("t");
  React.useEffect(() => {
    if (!linkToken || !authToken) return;
    const token = parseCheckinToken(linkToken);
    setParams({}, { replace: true });
    if (!token) return;
    (async () => {
      try {
        const res = await timedFetch(`/api/admin/checkin?t=${encodeURIComponent(token)}`, { headers: authHeaders });
        const data = (await res.json().catch(() => ({}))) as { registration?: ServerCard; sameEdition?: boolean };
        const card = data.registration;
        if (!res.ok || !card) {
          showResult({ kind: "error", title: "QR não encontrado", detail: "Este código não é de nenhuma inscrição." });
        } else if (!data.sameEdition) {
          showResult({ kind: "error", title: formatName(card.name), detail: "Este QR é de outra caminhada." });
        } else if (card.checked_in_at) {
          showResult({
            kind: "warn",
            title: formatName(card.name),
            detail: `JÁ credenciado por ${shortEmail(card.checked_in_by)} às ${formatCheckinTime(card.checked_in_at)}.`,
            card,
          });
        } else if (card.status !== "PAID") {
          showResult({ kind: "error", title: formatName(card.name), detail: "Inscrição NÃO está paga.", card });
        } else {
          setResult({
            kind: "info",
            title: formatName(card.name),
            detail: "Confira a pessoa e toque em Credenciar.",
            card,
            pending: { token, id: card.id, name: card.name },
          });
        }
      } catch {
        const person = cacheRef.current?.people.find((p) => p.token === token);
        if (person) {
          setResult({
            kind: "info",
            title: formatName(person.name),
            detail: "Sem sinal. Toque em Credenciar para guardar a baixa no celular.",
            pending: { token, id: person.id, name: person.name },
          });
        } else {
          showResult({ kind: "error", title: "Sem sinal", detail: "Não foi possível conferir este QR agora." });
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkToken]);

  // --- Plano B: busca --------------------------------------------------------

  const digits = query.replace(/\D/g, "");
  const isCpf = digits.length === 11 && !/[a-zA-ZÀ-ÿ]/.test(query);

  const searchCpf = async () => {
    setBusy(true);
    try {
      // POST, e não GET: CPF em query string fica em log de servidor e no
      // histórico do navegador.
      const res = await timedFetch("/api/admin/checkin-cpf", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ cpf: digits }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; registration?: ServerCard };
      const card = data.registration;
      if (res.status === 404) {
        showResult({ kind: "error", title: "CPF sem inscrição nesta caminhada" });
      } else if (!res.ok || !card) {
        showResult({ kind: "error", title: "Busca por CPF indisponível", detail: "Use a busca por nome." });
      } else {
        const person = cacheRef.current?.people.find((p) => p.id === card.id);
        setResult({
          kind: card.checked_in_at ? "warn" : card.status === "PAID" ? "info" : "error",
          title: formatName(card.name),
          detail: card.checked_in_at
            ? `JÁ credenciado por ${shortEmail(card.checked_in_by)} às ${formatCheckinTime(card.checked_in_at)}.`
            : card.status === "PAID"
            ? "Confira a pessoa e toque em Credenciar."
            : "Inscrição NÃO está paga.",
          card,
          pending:
            !card.checked_in_at && card.status === "PAID"
              ? { token: person?.token ?? null, id: card.id, name: card.name }
              : null,
        });
      }
    } catch {
      showResult({
        kind: "error",
        title: "Sem sinal",
        detail: "A busca por CPF precisa de internet. Use a busca por nome, que funciona sem sinal.",
      });
    } finally {
      setBusy(false);
    }
  };

  const nameMatches =
    !isCpf && query.trim().length >= 2 && cache
      ? cache.people.filter((p) => inc(p.name, query)).slice(0, MAX_NAME_RESULTS)
      : [];

  const confirmPending = () => {
    const pending = result?.pending;
    if (!pending) return;
    setResult(null);
    if (pending.token) void checkInToken(pending.token);
    else void checkInId(pending.id, pending.name);
  };

  const clearDevice = () => {
    if (queue.length > 0) {
      window.alert("Ainda há baixas na fila. Espere o sinal voltar e elas serem enviadas antes de apagar.");
      return;
    }
    if (!window.confirm("Apagar a lista e os conflitos guardados neste celular?")) return;
    saveCache(null);
    setConflicts([]);
    localStorage.removeItem(CONFLICTS_KEY);
  };

  // --- Render ------------------------------------------------------------

  if (authError && queue.length === 0) {
    return (
      <div style={s.page}>
        <h1 style={s.title}>Leitor de QR</h1>
        <AuthNotice />
      </div>
    );
  }

  const paid = cache?.people.filter((p) => p.status === "PAID") ?? [];
  const done = paid.filter((p) => p.checked_in_at).length;
  const editionLabel = cache?.edition
    ? `${WALK_LABEL[cache.edition.walk] ?? cache.edition.walk} ${cache.edition.year}`
    : "";
  const savedAt = cache
    ? new Date(cache.savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : null;
  const card = result?.card ?? null;
  const med = (card?.allergy_medication_details || "").trim();
  const restr = (card?.dietary_restriction_details || "").trim();

  return (
    <div style={s.page}>
      <div style={s.header}>
        <h1 style={s.title}>Leitor de QR{editionLabel && ` — ${editionLabel}`}</h1>
        <Link to="/admin/credenciamento" style={s.link}>
          Lista por nome
        </Link>
      </div>

      <div style={s.statusRow}>
        {online ? (
          <span style={chipStyle("#15803d", "#f0fdf4", "#86efac")}>Com sinal</span>
        ) : (
          <span style={chipStyle("#b91c1c", "#fef2f2", "#fecaca")}>Sem sinal</span>
        )}
        <span style={chipStyle("#15803d", "#f0fdf4", "#86efac")}>
          Credenciados {done}/{paid.length}
        </span>
        {queue.length > 0 && (
          <span style={chipStyle("#92400e", "#fffbeb", "#fde68a")}>
            {queue.length} aguardando envio
          </span>
        )}
        {savedAt && <span style={chipStyle("#374151", "#f3f4f6", "#e5e7eb")}>Lista das {savedAt}</span>}
      </div>

      {authError && queue.length > 0 && (
        <p style={s.conflict}>
          Sua sessão expirou. Entre de novo no painel para enviar as {queue.length} baixas guardadas — elas não se
          perdem.
        </p>
      )}
      {listError && <p style={s.muted}>{listError}</p>}
      {cache && Date.now() - cache.savedAt > STALE_LIST_MS && (
        <p style={s.conflict}>
          A lista guardada é de {new Date(cache.savedAt).toLocaleDateString("pt-BR")} e pode ser de outra caminhada.
          Atualize com sinal: sem isso, o credenciamento sem internet fica bloqueado.
        </p>
      )}
      {heldCount > 0 && (
        <p style={s.conflict}>
          {heldCount} leitura(s) sem sinal foram feitas por outro login neste celular e não foram enviadas. O ideal é
          quem leu entrar de novo para enviar.{" "}
          <button
            type="button"
            style={s.secondaryBtn}
            onClick={() => {
              if (!window.confirm("Enviar essas leituras com o seu login? A baixa ficará registrada no seu nome.")) return;
              sendOthersRef.current = true;
              void syncQueue();
            }}
          >
            Enviar no meu nome
          </button>
        </p>
      )}

      {result && (
        <div role="status" style={{ ...s.result, ...RESULT_STYLE[result.kind] }}>
          <p style={s.resultTitle}>{result.title}</p>
          {result.detail && <p style={s.resultDetail}>{result.detail}</p>}
          {card && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {card.sleep_at_monastery === 1 && <span style={chipStyle("#b45309", "#fffbeb", "#fde68a")}>🏠 Pernoite</span>}
              {card.is_staff === 1 && <span style={chipStyle("#1f2937", "#f3f4f6", "#d1d5db")}>Staff</span>}
            </div>
          )}
          {med && <div style={s.alertMed}>💊 Medicação: {med}</div>}
          {restr && <div style={s.alertRestr}>🍽️ Restrição: {restr}</div>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {result.pending && (
              <button type="button" style={s.blueBtn} onClick={confirmPending} disabled={busy}>
                ✓ Credenciar
              </button>
            )}
            {result.undoId && (
              <button
                type="button"
                style={s.secondaryBtn}
                onClick={() => void undo(result.undoId as string, card?.name ?? result.title)}
              >
                Desfazer
              </button>
            )}
            {result.pending && (
              <button type="button" style={s.secondaryBtn} onClick={() => setResult(null)}>
                Fechar
              </button>
            )}
          </div>
        </div>
      )}

      {cameraOn ? (
        <>
          <div style={s.videoBox}>
            <video ref={videoRef} style={s.video} playsInline muted autoPlay />
            <div style={s.frame} />
          </div>
          <button type="button" style={{ ...s.secondaryBtn, width: "100%", marginTop: 8 }} onClick={stopCamera}>
            Fechar câmera
          </button>
        </>
      ) : (
        <button type="button" style={s.bigBtn} onClick={() => void startCamera()}>
          📷 Abrir câmera e ler QR codes
        </button>
      )}
      {cameraError && <p style={s.conflict}>{cameraError}</p>}

      <div style={s.section}>
        <h2 style={s.sectionTitle}>Sem QR? Busque por nome ou CPF</h2>
        <input
          style={s.input}
          placeholder="Nome (funciona sem sinal) ou CPF"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          inputMode="text"
          autoComplete="off"
        />
        {isCpf && (
          <button type="button" style={{ ...s.blueBtn, marginTop: 8 }} onClick={() => void searchCpf()} disabled={busy}>
            Buscar CPF
          </button>
        )}
        {nameMatches.map((p) => {
          const queued = p.token !== null && queue.some((q) => q.token === p.token);
          return (
            <div key={p.id} style={s.personRow}>
              <div>
                <div style={{ fontWeight: 800 }}>{formatName(p.name)}</div>
                <div style={s.muted}>
                  {p.status !== "PAID"
                    ? "Inscrição não paga"
                    : p.checked_in_at
                    ? `Credenciado${queued ? " (aguardando envio)" : ` às ${formatCheckinTime(p.checked_in_at)}`}`
                    : "A credenciar"}
                </div>
              </div>
              {p.status === "PAID" && !p.checked_in_at && (
                <button
                  type="button"
                  style={s.blueBtn}
                  disabled={busy}
                  onClick={() => (p.token ? void checkInToken(p.token) : void checkInId(p.id, p.name))}
                >
                  Credenciar
                </button>
              )}
            </div>
          );
        })}
        {!isCpf && query.trim().length >= 2 && nameMatches.length === 0 && (
          <p style={s.muted}>Ninguém com esse nome na lista guardada.</p>
        )}
      </div>

      {conflicts.length > 0 && (
        <div style={s.section}>
          <h2 style={s.sectionTitle}>Conflitos das leituras sem sinal</h2>
          {conflicts.map((c, i) => (
            <p key={`${c.name}-${i}`} style={s.conflict}>
              <strong>{c.name}</strong>: {c.text}
            </p>
          ))}
        </div>
      )}

      <div style={s.section}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" style={s.secondaryBtn} onClick={() => void loadList()} disabled={loadingList}>
            {loadingList ? "Atualizando…" : "🔄 Atualizar lista"}
          </button>
          {queue.length > 0 && (
            <button type="button" style={s.secondaryBtn} onClick={() => void syncQueue()}>
              Enviar fila agora
            </button>
          )}
          <button type="button" style={s.secondaryBtn} onClick={clearDevice}>
            Apagar dados deste celular
          </button>
        </div>
        <p style={s.muted}>
          Abra esta tela com sinal, antes de entrar no mosteiro, e não recarregue a página lá dentro. Sem sinal, as
          leituras ficam guardadas neste celular e são enviadas sozinhas quando a internet voltar.
        </p>
      </div>
    </div>
  );
};

export default LeitorCredenciamento;
