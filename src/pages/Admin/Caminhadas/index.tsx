import React from "react";
import AuthNotice from "../AuthNotice";
import { WALKS } from "../../../data/walks";
import landingTexts from "../../../i18n/locales/pt-BR/landing.json";
import {
  GeneralKey,
  WalkKey,
  WalkSettingsView,
  SettingsState,
  WALK_NAMES,
  WALKS_IN_YEAR_ORDER,
  centsToInput,
  formatMoney,
  formatWhen,
  inputToCents,
  isoToBrasiliaInput,
  keepOrConvert,
  messageForError,
  suggestAgostoDates,
} from "./helpers";

/**
 * `/admin/caminhadas` — datas, valores e vagas de cada caminhada (migration 045).
 *
 * Tudo o que antes exigia trocar env ou secret na Cloudflare: abertura e
 * encerramento das inscrições, valor, vagas, a data do Caminho e as linhas do
 * cartão e do cronograma da home. Campo em branco = vale o padrão de antes
 * (env/secret); a tela mostra qual é.
 *
 * A abertura e o fechamento passam a valer SOZINHOS pela data. A chave de
 * `/admin/sistema` continua existindo como trava manual.
 */

const STORAGE_KEY = "admin_jwt";

/** O texto de sempre, para mostrar no campo em branco. */
const CODE_TEXTS = Object.fromEntries(WALKS.map(walk => [walk.key, walk]));
const CODE_ROUTE = (landingTexts.schedule.distance.items as string[]).join("\n");
const CODE_CLOSING = (landingTexts.schedule.distance.closingLines as string[]).join("\n");

interface FormState {
  cardName: string;
  cardTagline: string;
  cardDescription: string;
  cardMotto: string;
  scheduleRoute: string;
  scheduleClosing: string;
  editionLabel: string;
  eventDate: string;
  arrivalDate: string;
  details: string;
  scheduleArrival: string;
  scheduleWalk: string;
  opensAt: string;
  closesAt: string;
  cost: string;
  monasteryCost: string;
  maxRegistrations: string;
  maxRegistrationsSleep: string;
}

const emptyForm: FormState = {
  cardName: "",
  cardTagline: "",
  cardDescription: "",
  cardMotto: "",
  scheduleRoute: "",
  scheduleClosing: "",
  editionLabel: "",
  eventDate: "",
  arrivalDate: "",
  details: "",
  scheduleArrival: "",
  scheduleWalk: "",
  opensAt: "",
  closesAt: "",
  cost: "",
  monasteryCost: "",
  maxRegistrations: "",
  maxRegistrationsSleep: "",
};

function toForm(row: WalkSettingsView | undefined): FormState {
  if (!row) return emptyForm;
  return {
    cardName: row.cardName ?? "",
    cardTagline: row.cardTagline ?? "",
    cardDescription: row.cardDescription ?? "",
    cardMotto: row.cardMotto ?? "",
    scheduleRoute: row.scheduleRoute ?? "",
    scheduleClosing: row.scheduleClosing ?? "",
    editionLabel: row.editionLabel ?? "",
    eventDate: row.eventDate ?? "",
    arrivalDate: row.arrivalDate ?? "",
    details: row.details ?? "",
    scheduleArrival: row.scheduleArrival ?? "",
    scheduleWalk: row.scheduleWalk ?? "",
    opensAt: isoToBrasiliaInput(row.opensAt),
    closesAt: isoToBrasiliaInput(row.closesAt),
    cost: centsToInput(row.costCents),
    monasteryCost: centsToInput(row.monasteryCostCents),
    maxRegistrations: row.maxRegistrations === null ? "" : String(row.maxRegistrations),
    maxRegistrationsSleep:
      row.maxRegistrationsSleep === null ? "" : String(row.maxRegistrationsSleep),
  };
}

const s: Record<string, React.CSSProperties> = {
  page: { maxWidth: 960, margin: "0 auto", padding: "2rem 1rem", fontFamily: "sans-serif" },
  title: { fontSize: "1.5rem", marginBottom: "0.25rem" },
  subtitle: { color: "#555", marginBottom: "1.5rem", fontSize: "0.95rem", lineHeight: 1.6 },
  card: {
    border: "1px solid #e5e7eb",
    borderRadius: 14,
    padding: "18px 20px",
    background: "#fff",
    boxShadow: "0 6px 18px rgba(0,0,0,0.05)",
    marginBottom: 22,
  },
  cardTitle: { fontSize: "1.1rem", fontWeight: 800, color: "#1d2c5e", margin: "0 0 6px" },
  cardHelp: { color: "#6b7280", fontSize: "0.88rem", lineHeight: 1.6, margin: "0 0 14px" },
  groupTitle: {
    fontSize: "0.82rem",
    fontWeight: 800,
    color: "#374151",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    margin: "18px 0 8px",
  },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 },
  field: { display: "flex", flexDirection: "column", gap: 5, minWidth: 0 },
  label: { fontWeight: 700, fontSize: "0.8rem", color: "#374151" },
  hint: { fontSize: "0.76rem", color: "#6b7280", lineHeight: 1.4 },
  input: {
    padding: "0.55rem 0.7rem",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    fontSize: "16px",
    boxSizing: "border-box",
    width: "100%",
    minWidth: 0,
    background: "#fff",
  },
  textarea: {
    padding: "0.55rem 0.7rem",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    fontSize: "15px",
    boxSizing: "border-box",
    width: "100%",
    minHeight: 84,
    fontFamily: "inherit",
    lineHeight: 1.5,
    resize: "vertical",
  },
  row: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 16 },
  primaryBtn: {
    padding: "0.65rem 1.1rem",
    borderRadius: 10,
    border: "none",
    background: "#1d2c5e",
    color: "#fff",
    fontWeight: 700,
    fontSize: "0.92rem",
    cursor: "pointer",
    minHeight: 44,
  },
  ghostBtn: {
    padding: "0.55rem 0.9rem",
    borderRadius: 8,
    border: "1px solid #d1d5db",
    background: "#fff",
    color: "#374151",
    fontWeight: 600,
    fontSize: "0.85rem",
    cursor: "pointer",
    minHeight: 40,
  },
  btnOff: { opacity: 0.55, cursor: "not-allowed" },
  badge: {
    display: "inline-block",
    padding: "0.3rem 0.8rem",
    borderRadius: 999,
    fontWeight: 800,
    fontSize: "0.85rem",
    border: "1px solid",
  },
  open: { color: "#15803d", borderColor: "#86efac", background: "#f0fdf4" },
  closed: { color: "#b91c1c", borderColor: "#fecaca", background: "#fef2f2" },
  soon: { color: "#92400e", borderColor: "#fde68a", background: "#fffbeb" },
  facts: { margin: "12px 0 0", padding: 0, listStyle: "none", fontSize: "0.9rem", lineHeight: 1.8 },
  warnBox: {
    marginTop: 14,
    padding: "12px 14px",
    borderRadius: 10,
    background: "#fffbeb",
    border: "1px solid #fde68a",
    color: "#92400e",
    fontSize: "0.88rem",
    lineHeight: 1.6,
  },
  tabs: { display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 },
  tab: {
    padding: "0.45rem 0.9rem",
    borderRadius: 999,
    border: "1px solid #d1d5db",
    background: "#fff",
    fontWeight: 700,
    cursor: "pointer",
    minHeight: 40,
  },
  tabOn: { background: "#1d2c5e", color: "#fff", borderColor: "#1d2c5e" },
  ok: { color: "#15803d", fontWeight: 600, fontSize: "0.9rem" },
  error: { color: "#b91c1c", fontWeight: 600, fontSize: "0.9rem" },
};

const Field: React.FC<{
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ id, label, hint, children }) => (
  <div style={s.field}>
    <label style={s.label} htmlFor={id}>
      {label}
    </label>
    {children}
    {hint && <span style={s.hint}>{hint}</span>}
  </div>
);

interface WalkFormProps {
  year: number;
  walk: WalkKey;
  row: WalkSettingsView | undefined;
  state: SettingsState;
  canEdit: boolean;
  onSave: (body: Record<string, unknown>) => Promise<string | null>;
}

const WalkForm: React.FC<WalkFormProps> = ({ year, walk, row, state, canEdit, onSave }) => {
  const [form, setForm] = React.useState<FormState>(() => toForm(row));
  const [isBusy, setIsBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ ok: boolean; text: string } | null>(null);

  // Salvou e voltou do servidor: o formulário segue a linha gravada. Só pela
  // data da alteração — salvar OUTRA caminhada não pode apagar o que está
  // sendo digitado nesta. (Trocar de ano remonta o componente pela key.)
  const savedAt = row?.updatedAt;
  React.useEffect(() => {
    setForm(toForm(row));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedAt]);

  const set = (key: keyof FormState) => (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setForm(current => ({ ...current, [key]: event.target.value }));
    setResult(null);
  };

  const id = (name: string) => `walk-${walk}-${year}-${name}`;
  const isCurrent = state.current.year === year && state.current.walk === walk;
  const defaults = state.envDefaults;
  const defaultsApply = defaults.year === year && defaults.walk === walk;

  const placeholderMoney = (cents: number | null) =>
    cents !== null ? `Padrão: ${formatMoney(cents)}` : "Sem valor";

  const save = async () => {
    const cost = inputToCents(form.cost);
    const monasteryCost = inputToCents(form.monasteryCost);
    if (cost === undefined || monasteryCost === undefined) {
      setResult({ ok: false, text: "Valor inválido. Use só números, como 100 ou 99,90." });
      return;
    }
    const toInt = (raw: string) => (raw.trim() === "" ? null : Number(raw));
    setIsBusy(true);
    setResult(null);
    const error = await onSave({
      action: "saveWalk",
      year,
      walk,
      cardName: form.cardName,
      cardTagline: form.cardTagline,
      cardDescription: form.cardDescription,
      cardMotto: form.cardMotto,
      scheduleRoute: form.scheduleRoute,
      scheduleClosing: form.scheduleClosing,
      editionLabel: form.editionLabel,
      eventDate: form.eventDate,
      arrivalDate: form.arrivalDate,
      details: form.details,
      scheduleArrival: form.scheduleArrival,
      scheduleWalk: form.scheduleWalk,
      opensAt: keepOrConvert(form.opensAt, row?.opensAt ?? null),
      closesAt: keepOrConvert(form.closesAt, row?.closesAt ?? null, true),
      costCents: cost,
      monasteryCostCents: monasteryCost,
      maxRegistrations: toInt(form.maxRegistrations),
      maxRegistrationsSleep: toInt(form.maxRegistrationsSleep),
    });
    setIsBusy(false);
    setResult(error ? { ok: false, text: error } : { ok: true, text: "Salvo. O site mostra os novos dados em até 1 minuto." });
  };

  const suggest = () => {
    const { arrival, event } = suggestAgostoDates(year);
    setForm(current => ({ ...current, arrivalDate: arrival, eventDate: event }));
    setResult(null);
  };

  return (
    <section style={s.card} aria-labelledby={id("title")}>
      <h2 style={s.cardTitle} id={id("title")}>
        {WALK_NAMES[walk]} {year}
        {isCurrent && (
          <span style={{ ...s.badge, ...s.open, marginLeft: 10, fontSize: "0.75rem" }}>
            em andamento
          </span>
        )}
      </h2>
      {row?.updatedBy && (
        <p style={s.cardHelp}>
          Última alteração: {formatWhen(row.updatedAt)} por {row.updatedBy}.
        </p>
      )}

      <h3 style={s.groupTitle}>Textos do cartão na home</h3>
      <p style={s.cardHelp}>
        Em branco: o texto de sempre (aparece apagado dentro do campo). Para não mostrar o
        lema ou a frase, escreva só um traço: -
      </p>
      <div style={s.grid}>
        <Field id={id("name")} label="Nome">
          <input
            id={id("name")}
            style={s.input}
            value={form.cardName}
            onChange={set("cardName")}
            placeholder={CODE_TEXTS[walk]?.name}
            maxLength={80}
            disabled={!canEdit}
          />
        </Field>
        <Field id={id("motto")} label="Lema">
          <input
            id={id("motto")}
            style={s.input}
            value={form.cardMotto}
            onChange={set("cardMotto")}
            placeholder={CODE_TEXTS[walk]?.motto ?? "Sem lema"}
            maxLength={300}
            disabled={!canEdit}
          />
        </Field>
      </div>
      <div style={{ ...s.grid, marginTop: 12 }}>
        <Field id={id("tagline")} label="Frase de apresentação">
          <textarea
            id={id("tagline")}
            style={{ ...s.textarea, minHeight: 60 }}
            value={form.cardTagline}
            onChange={set("cardTagline")}
            maxLength={300}
            placeholder={CODE_TEXTS[walk]?.tagline}
            disabled={!canEdit}
          />
        </Field>
        <Field id={id("description")} label="Descrição">
          <textarea
            id={id("description")}
            style={s.textarea}
            value={form.cardDescription}
            onChange={set("cardDescription")}
            maxLength={2000}
            placeholder={CODE_TEXTS[walk]?.description}
            disabled={!canEdit}
          />
        </Field>
      </div>

      <h3 style={s.groupTitle}>Data e informações no site</h3>
      <div style={s.grid}>
        <Field id={id("edition")} label="Edição" hint='Ex.: "1ª", "20ª". Em branco não aparece.'>
          <input
            id={id("edition")}
            style={s.input}
            value={form.editionLabel}
            onChange={set("editionLabel")}
            maxLength={20}
            disabled={!canEdit}
          />
        </Field>
        <Field
          id={id("event")}
          label="Data do Caminho"
          hint="Em branco: o site mostra a caminhada como “em preparação”."
        >
          <input
            id={id("event")}
            style={s.input}
            type="date"
            value={form.eventDate}
            onChange={set("eventDate")}
            disabled={!canEdit}
          />
        </Field>
        <Field id={id("arrival")} label="Chegada / pernoite" hint="Só se houver chegada na véspera.">
          <input
            id={id("arrival")}
            style={s.input}
            type="date"
            value={form.arrivalDate}
            onChange={set("arrivalDate")}
            disabled={!canEdit}
          />
        </Field>
      </div>
      {walk === "agosto" && canEdit && (
        <div style={s.row}>
          <button type="button" style={s.ghostBtn} onClick={suggest}>
            Preencher pela regra de agosto
          </button>
          <span style={s.hint}>
            Sábado para domingo, no fim de semana mais próximo de 02/08 (
            {(() => {
              const { arrival, event } = suggestAgostoDates(year);
              return `${arrival.split("-").reverse().join("/")} e ${event.split("-").reverse().join("/")}`;
            })()}
            ).
          </span>
        </div>
      )}
      <div style={{ ...s.grid, marginTop: 12 }}>
        <Field id={id("details")} label="Linhas do cartão" hint="Uma informação por linha.">
          <textarea
            id={id("details")}
            style={s.textarea}
            value={form.details}
            onChange={set("details")}
            maxLength={2000}
            disabled={!canEdit}
          />
        </Field>
      </div>
      {walk === "agosto" && (
        <div style={{ ...s.grid, marginTop: 12 }}>
          <Field
            id={id("sched-arrival")}
            label="Cronograma: dia da chegada"
            hint="Uma linha por horário. O título usa a data de chegada."
          >
            <textarea
              id={id("sched-arrival")}
              style={s.textarea}
              value={form.scheduleArrival}
              onChange={set("scheduleArrival")}
              maxLength={2000}
              disabled={!canEdit}
            />
          </Field>
          <Field
            id={id("sched-walk")}
            label="Cronograma: dia do Caminho"
            hint="Uma linha por horário. O título usa a data do Caminho."
          >
            <textarea
              id={id("sched-walk")}
              style={{ ...s.textarea, minHeight: 150 }}
              value={form.scheduleWalk}
              onChange={set("scheduleWalk")}
              maxLength={2000}
              disabled={!canEdit}
            />
          </Field>
          <Field
            id={id("sched-route")}
            label="Cronograma: percurso, chegada e encerramento"
            hint="Uma linha por item. Em branco: o texto de sempre."
          >
            <textarea
              id={id("sched-route")}
              style={{ ...s.textarea, minHeight: 150 }}
              value={form.scheduleRoute}
              onChange={set("scheduleRoute")}
              maxLength={2000}
              placeholder={CODE_ROUTE}
              disabled={!canEdit}
            />
          </Field>
          <Field
            id={id("sched-closing")}
            label="Cronograma: linhas finais (em destaque)"
            hint="Ex.: “A PAZ A TODOS.” Uma por linha."
          >
            <textarea
              id={id("sched-closing")}
              style={{ ...s.textarea, minHeight: 60 }}
              value={form.scheduleClosing}
              onChange={set("scheduleClosing")}
              maxLength={2000}
              placeholder={CODE_CLOSING}
              disabled={!canEdit}
            />
          </Field>
        </div>
      )}

      <h3 style={s.groupTitle}>Inscrições</h3>
      <p style={s.cardHelp}>
        Horário de Brasília. Abrem e fecham sozinhas nessas datas. Deixe as duas em branco
        enquanto a inscrição desta caminhada não estiver anunciada.
      </p>
      <div style={s.grid}>
        <Field
          id={id("opens")}
          label="Abertura"
          hint={
            !form.opensAt && defaultsApply && defaults.opensAt
              ? `Padrão: ${formatWhen(Date.parse(defaults.opensAt))}`
              : undefined
          }
        >
          <input
            id={id("opens")}
            style={s.input}
            type="datetime-local"
            value={form.opensAt}
            onChange={set("opensAt")}
            disabled={!canEdit}
          />
        </Field>
        <Field
          id={id("closes")}
          label="Encerramento"
          hint={
            !form.closesAt && defaultsApply && defaults.closesAt
              ? `Padrão: ${formatWhen(Date.parse(defaults.closesAt))}`
              : undefined
          }
        >
          <input
            id={id("closes")}
            style={s.input}
            type="datetime-local"
            value={form.closesAt}
            onChange={set("closesAt")}
            disabled={!canEdit}
          />
        </Field>
        <Field id={id("cost")} label="Valor da inscrição (R$)" hint="Em branco: vale o valor de sempre.">
          <input
            id={id("cost")}
            style={s.input}
            inputMode="decimal"
            value={form.cost}
            onChange={set("cost")}
            placeholder={placeholderMoney(defaults.costCents)}
            disabled={!canEdit}
          />
        </Field>
        <Field
          id={id("monastery-cost")}
          label="Valor com pernoite (R$)"
          hint="Em branco: o mesmo da inscrição."
        >
          <input
            id={id("monastery-cost")}
            style={s.input}
            inputMode="decimal"
            value={form.monasteryCost}
            onChange={set("monasteryCost")}
            disabled={!canEdit}
          />
        </Field>
        <Field
          id={id("spots")}
          label="Vagas"
          hint={
            isCurrent && state.effective.taken !== null
              ? `${state.effective.taken} já ocupadas (pagas ou aguardando PIX).`
              : "Peregrinos. A equipe (staff) tem vagas à parte."
          }
        >
          <input
            id={id("spots")}
            style={s.input}
            type="number"
            min={0}
            inputMode="numeric"
            value={form.maxRegistrations}
            onChange={set("maxRegistrations")}
            disabled={!canEdit}
          />
        </Field>
        <Field id={id("sleep")} label="Vagas de pernoite" hint="0 = sem pernoite no mosteiro.">
          <input
            id={id("sleep")}
            style={s.input}
            type="number"
            min={0}
            inputMode="numeric"
            value={form.maxRegistrationsSleep}
            onChange={set("maxRegistrationsSleep")}
            disabled={!canEdit}
          />
        </Field>
      </div>

      {canEdit && (
        <div style={s.row}>
          <button
            type="button"
            style={{ ...s.primaryBtn, ...(isBusy ? s.btnOff : {}) }}
            onClick={save}
            disabled={isBusy}
          >
            {isBusy ? "Salvando…" : `Salvar ${WALK_NAMES[walk]} ${year}`}
          </button>
          {result && <span style={result.ok ? s.ok : s.error}>{result.text}</span>}
        </div>
      )}
    </section>
  );
};

type GeneralFormState = Record<GeneralKey, string>;

function generalToForm(state: SettingsState): GeneralFormState {
  const g = state.general;
  return {
    payment_deadline_hours: g.payment_deadline_hours ?? "",
    max_registrations_staff: g.max_registrations_staff ?? "",
    photo_price_cents: g.photo_price_cents ? centsToInput(Number(g.photo_price_cents)) : "",
    photo_download_days: g.photo_download_days ?? "",
    photo_sale_until: isoToBrasiliaInput(g.photo_sale_until ?? null),
  };
}

const GeneralForm: React.FC<{
  state: SettingsState;
  canEdit: boolean;
  onSave: (body: Record<string, unknown>) => Promise<string | null>;
}> = ({ state, canEdit, onSave }) => {
  const [form, setForm] = React.useState<GeneralFormState>(() => generalToForm(state));
  const [isBusy, setIsBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ ok: boolean; text: string } | null>(null);
  const savedKey = JSON.stringify(state.general);
  React.useEffect(() => {
    setForm(generalToForm(state));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  const d = state.generalDefaults;
  const set = (key: GeneralKey) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setForm(current => ({ ...current, [key]: event.target.value }));
    setResult(null);
  };
  const toInt = (raw: string) => (raw.trim() === "" ? null : Number(raw));

  const save = async () => {
    const photo = inputToCents(form.photo_price_cents);
    if (photo === undefined) {
      setResult({ ok: false, text: "Preço da foto inválido. Use só números, como 5 ou 4,90." });
      return;
    }
    setIsBusy(true);
    setResult(null);
    const error = await onSave({
      action: "saveGeneral",
      payment_deadline_hours: toInt(form.payment_deadline_hours),
      max_registrations_staff: toInt(form.max_registrations_staff),
      photo_price_cents: photo,
      photo_download_days: toInt(form.photo_download_days),
      photo_sale_until: keepOrConvert(form.photo_sale_until, state.general.photo_sale_until ?? null, true),
    });
    setIsBusy(false);
    setResult(error ? { ok: false, text: error } : { ok: true, text: "Salvo. O site mostra os novos dados em até 1 minuto." });
  };

  const hint = (value: string | null, format: (v: string) => string) =>
    value ? `Em branco: ${format(value)}.` : undefined;

  return (
    <section style={s.card} aria-labelledby="general-title">
      <h2 style={s.cardTitle} id="general-title">
        Ajustes gerais
      </h2>
      <p style={s.cardHelp}>Valem para todas as caminhadas. Campo em branco usa o padrão.</p>
      <div style={s.grid}>
        <Field
          id="general-pix"
          label="Prazo do PIX da inscrição (horas)"
          hint={`${hint(d.payment_deadline_hours, v => `${v}h`) ?? ""} Passado o prazo, a inscrição pendente é cancelada.`.trim()}
        >
          <input
            id="general-pix"
            style={s.input}
            type="number"
            min={1}
            max={168}
            inputMode="numeric"
            value={form.payment_deadline_hours}
            onChange={set("payment_deadline_hours")}
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="general-staff"
          label="Vagas da equipe (staff)"
          hint={hint(d.max_registrations_staff, v => (Number(v) >= 999999 ? "sem limite" : `${v} vagas`))}
        >
          <input
            id="general-staff"
            style={s.input}
            type="number"
            min={0}
            inputMode="numeric"
            value={form.max_registrations_staff}
            onChange={set("max_registrations_staff")}
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="general-photo-price"
          label="Preço de cada foto (R$)"
          hint={hint(d.photo_price_cents, v => formatMoney(Number(v)))}
        >
          <input
            id="general-photo-price"
            style={s.input}
            inputMode="decimal"
            value={form.photo_price_cents}
            onChange={set("photo_price_cents")}
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="general-photo-days"
          label="Dias para baixar as fotos pagas"
          hint={hint(d.photo_download_days, v => `${v} dias`)}
        >
          <input
            id="general-photo-days"
            style={s.input}
            type="number"
            min={1}
            inputMode="numeric"
            value={form.photo_download_days}
            onChange={set("photo_download_days")}
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="general-photo-until"
          label="Fim da venda das fotos"
          hint={hint(d.photo_sale_until, v => formatWhen(Date.parse(v)))}
        >
          <input
            id="general-photo-until"
            style={s.input}
            type="datetime-local"
            value={form.photo_sale_until}
            onChange={set("photo_sale_until")}
            disabled={!canEdit}
          />
        </Field>
      </div>
      {canEdit && (
        <div style={s.row}>
          <button
            type="button"
            style={{ ...s.primaryBtn, ...(isBusy ? s.btnOff : {}) }}
            onClick={save}
            disabled={isBusy}
          >
            {isBusy ? "Salvando…" : "Salvar ajustes gerais"}
          </button>
          {result && <span style={result.ok ? s.ok : s.error}>{result.text}</span>}
        </div>
      )}
    </section>
  );
};

const AdminCaminhadas: React.FC = () => {
  const [token] = React.useState<string | null>(() => localStorage.getItem(STORAGE_KEY));
  const [state, setState] = React.useState<SettingsState | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [authError, setAuthError] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [year, setYear] = React.useState<number | null>(null);
  const [switchTo, setSwitchTo] = React.useState<string>("");
  const [switchBusy, setSwitchBusy] = React.useState(false);
  const [switchError, setSwitchError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!token) {
      setAuthError(true);
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/admin/registration-settings", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 || res.status === 403) {
        setAuthError(true);
        return;
      }
      if (!res.ok) {
        setLoadError("Não foi possível carregar. Tente de novo.");
        return;
      }
      const data = (await res.json()) as SettingsState;
      setState(data);
      setYear(current => current ?? data.current.year);
    } catch {
      setLoadError("Não foi possível carregar. Tente de novo.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  React.useEffect(() => {
    load();
  }, [load]);

  const post = async (body: Record<string, unknown>): Promise<string | null> => {
    if (!token) return "Sessão expirada. Entre de novo.";
    try {
      const res = await fetch("/api/admin/registration-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as SettingsState & { error?: string };
      if (!res.ok) return messageForError(data.error);
      setState(data);
      return null;
    } catch {
      return "Falha de conexão. Tente de novo.";
    }
  };

  if (authError) {
    return (
      <div style={s.page}>
        <h1 style={s.title}>Caminhadas e inscrições</h1>
        <AuthNotice message="Você precisa estar logado como admin." />
      </div>
    );
  }

  if (loading || !state || year === null) {
    return (
      <div style={s.page}>
        <h1 style={s.title}>Caminhadas e inscrições</h1>
        <p>{loadError ?? "Carregando…"}</p>
      </div>
    );
  }

  const { current, effective } = state;
  const canEdit = state.canEdit;
  const now = Date.now();
  const status = effective.isClosed
    ? { style: s.closed, text: "Inscrições encerradas" }
    : effective.isOpen
      ? { style: s.open, text: effective.isForced ? "Inscrições abertas (teste)" : "Inscrições abertas" }
      : { style: s.soon, text: `Inscrições abrem em ${formatWhen(effective.opensAt)}` };

  const years = Array.from(
    new Set([...state.walks.map(w => w.year), current.year, new Date(now).getFullYear() + 1])
  ).sort((a, b) => a - b);

  const readyToSwitch = state.walks.filter(
    w =>
      w.opensAt &&
      w.closesAt &&
      w.maxRegistrations !== null &&
      w.maxRegistrationsSleep !== null &&
      !(w.year === current.year && w.walk === current.walk)
  );

  const switchCurrent = async () => {
    const [y, w] = switchTo.split(":");
    setSwitchBusy(true);
    setSwitchError(null);
    const error = await post({ action: "setCurrent", year: Number(y), walk: w });
    setSwitchBusy(false);
    if (error) setSwitchError(error);
    else setSwitchTo("");
  };

  return (
    <div style={s.page}>
      <h1 style={s.title}>Caminhadas e inscrições</h1>
      <p style={s.subtitle}>
        Datas, valores e vagas de cada caminhada. O que você salvar aqui vale no site na hora,
        sem mexer na Cloudflare. Campo em branco usa o padrão de antes.
      </p>

      {state.tableMissing && (
        <div style={{ ...s.warnBox, marginBottom: 22 }}>
          A tabela desta tela ainda não existe no banco (migration 045). O site segue com os
          valores de antes; salvar só funciona depois que ela for aplicada.
        </div>
      )}
      {!canEdit && (
        <div style={{ ...s.warnBox, marginBottom: 22 }}>
          Só o admin geral pode alterar. Você está vendo em modo leitura.
        </div>
      )}

      <section style={s.card}>
        <h2 style={s.cardTitle}>
          Em andamento: {current.label} {current.year}
        </h2>
        <span style={{ ...s.badge, ...status.style }}>{status.text}</span>
        <ul style={s.facts}>
          <li>
            <strong>Inscrições:</strong> de {formatWhen(effective.opensAt)} a{" "}
            {effective.closesAt ? formatWhen(effective.closesAt) : "sem data de fim"}
          </li>
          <li>
            <strong>Valor:</strong>{" "}
            {effective.priceCents !== null ? formatMoney(effective.priceCents) : "sem valor (o PIX é recusado)"}
            {effective.maxRegistrationsSleep > 0 && effective.monasteryPriceCents !== null
              ? ` · com pernoite ${formatMoney(effective.monasteryPriceCents)}`
              : ""}
          </li>
          <li>
            <strong>Vagas:</strong>{" "}
            {effective.taken !== null ? `${effective.taken} de ` : ""}
            {effective.maxRegistrations}
            {effective.maxRegistrationsSleep > 0
              ? ` · pernoite: ${effective.maxRegistrationsSleep}`
              : " · sem pernoite"}
          </li>
          <li>
            <strong>Prazo do PIX:</strong> {state.paymentDeadlineHours}h depois da inscrição
          </li>
        </ul>
        <p style={{ ...s.cardHelp, marginTop: 12, marginBottom: 0 }}>
          A chave manual de abrir e encerrar continua em Sistema › Inscrições abertas/encerradas.
        </p>

        {canEdit && readyToSwitch.length > 0 && (
          <>
            <h3 style={s.groupTitle}>Trocar a caminhada em andamento</h3>
            <div style={s.row}>
              <select
                aria-label="Caminhada que passa a estar em andamento"
                style={{ ...s.input, width: "auto", flex: "1 1 220px" }}
                value={switchTo}
                onChange={event => {
                  setSwitchTo(event.target.value);
                  setSwitchError(null);
                }}
              >
                <option value="">Escolha…</option>
                {readyToSwitch.map(w => (
                  <option key={`${w.year}:${w.walk}`} value={`${w.year}:${w.walk}`}>
                    {WALK_NAMES[w.walk]} {w.year}
                  </option>
                ))}
              </select>
            </div>
            {switchTo && (
              <div style={s.warnBox}>
                <p style={{ margin: "0 0 10px" }}>
                  <strong>Troque só depois que {current.label} {current.year} acontecer.</strong>{" "}
                  A inscrição, o Meu Caminho, o QR do credenciamento e a lista de inscritos
                  passam a mostrar a nova caminhada na hora.
                </p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    style={{ ...s.primaryBtn, ...(switchBusy ? s.btnOff : {}) }}
                    onClick={switchCurrent}
                    disabled={switchBusy}
                  >
                    {switchBusy ? "Trocando…" : "Sim, trocar agora"}
                  </button>
                  <button type="button" style={s.ghostBtn} onClick={() => setSwitchTo("")}>
                    Voltar
                  </button>
                </div>
                {switchError && <p style={{ ...s.error, margin: "10px 0 0" }}>{switchError}</p>}
              </div>
            )}
          </>
        )}
      </section>

      <GeneralForm state={state} canEdit={canEdit && !state.tableMissing} onSave={post} />

      <div style={s.tabs} role="tablist" aria-label="Ano">
        {years.map(y => (
          <button
            key={y}
            type="button"
            role="tab"
            aria-selected={y === year}
            style={{ ...s.tab, ...(y === year ? s.tabOn : {}) }}
            onClick={() => setYear(y)}
          >
            {y}
          </button>
        ))}
      </div>

      {WALKS_IN_YEAR_ORDER.map(walk => (
        <WalkForm
          key={`${year}-${walk}`}
          year={year}
          walk={walk}
          row={state.walks.find(w => w.year === year && w.walk === walk)}
          state={state}
          canEdit={canEdit && !state.tableMissing}
          onSave={post}
        />
      ))}
    </div>
  );
};

export default AdminCaminhadas;
