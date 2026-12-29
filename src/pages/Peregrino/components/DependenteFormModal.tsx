import React from "react";
import AvisoSaude from "../../../components/legal/AvisoSaude";
import { theme } from "../../../styles/theme";
import { useAddressByCep } from "../../../hooks/useAddressByCep";
import { DependentForm } from "../dependentesApi";

/**
 * O formulário de um dependente, numa janela sobre o Meu Caminho.
 *
 * Pensado para quem cadastra a mãe ou o avô: o caso comum (mora junto, sem
 * celular, o contato de emergência sou eu) é o que já vem marcado, e os campos
 * que ficam em branco usam os do titular. Só nome, CPF e nascimento são
 * obrigatórios.
 */

const c = theme.colors;

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(10,16,38,0.72)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
    zIndex: 2000,
  },
  modal: {
    position: "relative",
    background: c.surface,
    borderRadius: theme.radius.lg,
    padding: "20px 16px",
    width: "100%",
    maxWidth: 640,
    maxHeight: "90vh",
    overflowY: "auto",
    overflowX: "hidden",
    boxShadow: "0 24px 60px rgba(0,0,0,0.45)",
    boxSizing: "border-box",
  },
  head: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  title: { color: c.primary, fontSize: 19, fontWeight: 800, margin: 0 },
  close: {
    background: c.background,
    border: `1px solid ${c.border}`,
    borderRadius: 999,
    width: 32,
    height: 32,
    fontSize: 16,
    cursor: "pointer",
    flexShrink: 0,
    lineHeight: 1,
  },
  help: { color: c.muted, fontSize: 13, lineHeight: 1.6, margin: "6px 0 0" },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))",
    gap: 12,
    marginTop: 14,
  },
  wide: { gridColumn: "1 / -1" },
  field: { display: "flex", flexDirection: "column", gap: 6, minWidth: 0 },
  label: { fontWeight: 700, fontSize: 13, color: c.text },
  input: {
    width: "100%",
    padding: "0.65rem 0.75rem",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
    fontSize: 16,
    color: c.text,
    boxSizing: "border-box",
    background: c.surface,
  },
  locked: { background: "#f3f4f6", color: c.muted },
  hint: { color: c.muted, fontSize: 12, lineHeight: 1.5, margin: 0 },
  checkRow: { display: "flex", alignItems: "flex-start", gap: 8, fontSize: 14, color: c.text, lineHeight: 1.5 },
  checkbox: { width: 20, height: 20, marginTop: 1, flexShrink: 0 },
  section: { color: c.primary, fontSize: 14, fontWeight: 800, margin: "18px 0 0" },
  consent: {
    marginTop: 18,
    padding: "12px 14px",
    borderRadius: theme.radius.md,
    background: "#fffbeb",
    border: "1px solid #fde68a",
  },
  error: {
    marginTop: 14,
    padding: 12,
    borderRadius: theme.radius.sm,
    background: "#fef2f2",
    border: `1px solid ${c.warning}`,
    color: c.warningText,
    fontSize: 14,
  },
  actions: { display: "flex", gap: 10, flexWrap: "wrap", marginTop: 18 },
  primary: {
    padding: "0.8rem 1.2rem",
    borderRadius: theme.radius.sm,
    border: "none",
    background: `linear-gradient(150deg, ${c.gold} 0%, ${c.goldDark} 100%)`,
    color: "#4a3105",
    fontWeight: 800,
    fontSize: "1rem",
    cursor: "pointer",
  },
  ghost: {
    padding: "0.8rem 1.2rem",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
    background: c.surface,
    color: c.text,
    fontWeight: 700,
    fontSize: "1rem",
    cursor: "pointer",
  },
  off: { opacity: 0.55, cursor: "not-allowed" },
};

const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB",
  "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

function formatCpf(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

interface Props {
  /** null = cadastro novo; com valor = edição (o CPF não muda). */
  cpfMasked: string | null | undefined;
  isNew: boolean;
  initial: DependentForm;
  ownerName: string;
  ownerHasAddress: boolean;
  isBusy: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (form: DependentForm, cpf: string, confirmsAuthorization: boolean) => void;
}

const DependenteFormModal: React.FC<Props> = ({
  cpfMasked,
  isNew,
  initial,
  ownerName,
  ownerHasAddress,
  isBusy,
  error,
  onCancel,
  onSave,
}) => {
  const [form, setForm] = React.useState<DependentForm>(initial);
  const [cpf, setCpf] = React.useState("");
  const [authorized, setAuthorized] = React.useState(false);
  const { fetchAddress, loading: isLookingUpCep } = useAddressByCep();

  const set = <K extends keyof DependentForm>(key: K, value: DependentForm[K]) =>
    setForm(current => ({ ...current, [key]: value }));

  // Fecha com Esc, como as outras janelas do Meu Caminho.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isBusy, onCancel]);

  const handleCep = async (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 8);
    set("cep", digits);
    if (digits.length !== 8) return;
    const found = await fetchAddress(digits);
    if (found) {
      setForm(current => ({
        ...current,
        address: [found.street, found.neighborhood].filter(Boolean).join(" - ") || current.address,
        city: found.city || current.city,
        state: found.state || current.state,
      }));
    }
  };

  const ownerFirstName = ownerName.trim().split(" ")[0];
  const canSave = !isBusy && (!isNew || authorized);

  return (
    <div style={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="dep-form-title">
      <div style={styles.modal}>
        <div style={styles.head}>
          <h2 id="dep-form-title" style={styles.title}>
            {isNew ? "Cadastrar uma pessoa" : `Editar ${initial.name.split(" ")[0]}`}
          </h2>
          <button type="button" style={styles.close} onClick={onCancel} aria-label="Fechar" disabled={isBusy}>
            ✕
          </button>
        </div>
        <p style={styles.help}>
          Os dados da pessoa que você vai inscrever. O que ficar em branco usa os seus dados de
          contato.
        </p>

        <div style={styles.grid}>
          <label style={{ ...styles.field, ...styles.wide }}>
            <span style={styles.label}>Nome completo</span>
            <input
              style={styles.input}
              value={form.name}
              onChange={event => set("name", event.target.value)}
              autoComplete="off"
              maxLength={200}
            />
          </label>

          <label style={styles.field}>
            <span style={styles.label}>CPF</span>
            {isNew ? (
              <input
                style={styles.input}
                value={cpf}
                onChange={event => setCpf(formatCpf(event.target.value))}
                inputMode="numeric"
                autoComplete="off"
                placeholder="000.000.000-00"
              />
            ) : (
              <input style={{ ...styles.input, ...styles.locked }} value={cpfMasked ?? "—"} readOnly />
            )}
            {!isNew && (
              <span style={styles.hint}>O CPF não muda. Se estiver errado, remova e cadastre de novo.</span>
            )}
          </label>

          <label style={styles.field}>
            <span style={styles.label}>Data de nascimento</span>
            <input
              style={styles.input}
              type="date"
              value={form.dateOfBirth}
              onChange={event => set("dateOfBirth", event.target.value)}
              max={new Date().toISOString().slice(0, 10)}
            />
          </label>

          <label style={styles.field}>
            <span style={styles.label}>Sexo</span>
            <select style={styles.input} value={form.gender} onChange={event => set("gender", event.target.value)}>
              <option value="">Prefiro não informar</option>
              <option value="feminino">Feminino</option>
              <option value="masculino">Masculino</option>
              <option value="outro">Outro</option>
            </select>
          </label>

          <label style={styles.field}>
            <span style={styles.label}>Telefone da pessoa (opcional)</span>
            <input
              style={styles.input}
              value={form.phone}
              onChange={event => set("phone", event.target.value.replace(/[^\d() -]/g, ""))}
              inputMode="tel"
              placeholder="Em branco: o seu"
            />
          </label>
        </div>

        <p style={styles.section}>Endereço</p>
        <label style={{ ...styles.checkRow, marginTop: 8 }}>
          <input
            type="checkbox"
            style={styles.checkbox}
            checked={form.sameAddressAsOwner}
            onChange={event => set("sameAddressAsOwner", event.target.checked)}
          />
          <span>Mora comigo (mesmo endereço do meu cadastro)</span>
        </label>
        {form.sameAddressAsOwner && !ownerHasAddress && (
          <p style={{ ...styles.hint, marginTop: 6, color: "#92400e" }}>
            Seu endereço ainda não está no seu cadastro. Complete no Perfil antes de inscrever esta
            pessoa, ou desmarque e preencha o endereço dela.
          </p>
        )}
        {!form.sameAddressAsOwner && (
          <div style={styles.grid}>
            <label style={styles.field}>
              <span style={styles.label}>CEP</span>
              <input
                style={styles.input}
                value={form.cep}
                onChange={event => handleCep(event.target.value)}
                inputMode="numeric"
                placeholder="00000000"
              />
              {isLookingUpCep && <span style={styles.hint}>Buscando endereço…</span>}
            </label>
            <label style={{ ...styles.field, ...styles.wide }}>
              <span style={styles.label}>Endereço</span>
              <input style={styles.input} value={form.address} onChange={event => set("address", event.target.value)} />
            </label>
            <label style={styles.field}>
              <span style={styles.label}>Número</span>
              <input style={styles.input} value={form.number} onChange={event => set("number", event.target.value)} />
            </label>
            <label style={styles.field}>
              <span style={styles.label}>Complemento</span>
              <input
                style={styles.input}
                value={form.complement}
                onChange={event => set("complement", event.target.value)}
              />
            </label>
            <label style={styles.field}>
              <span style={styles.label}>Cidade</span>
              <input style={styles.input} value={form.city} onChange={event => set("city", event.target.value)} />
            </label>
            <label style={styles.field}>
              <span style={styles.label}>Estado</span>
              <select style={styles.input} value={form.state} onChange={event => set("state", event.target.value)}>
                <option value="">—</option>
                {UFS.map(uf => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <p style={styles.section}>Contato de emergência</p>
        <p style={{ ...styles.hint, marginTop: 4 }}>
          Em branco, o contato de emergência é você{ownerFirstName ? ` (${ownerFirstName})` : ""}.
        </p>
        <div style={styles.grid}>
          <label style={styles.field}>
            <span style={styles.label}>Nome</span>
            <input
              style={styles.input}
              value={form.emergencyContactName}
              onChange={event => set("emergencyContactName", event.target.value)}
            />
          </label>
          <label style={styles.field}>
            <span style={styles.label}>Telefone</span>
            <input
              style={styles.input}
              value={form.emergencyContactPhone}
              onChange={event => set("emergencyContactPhone", event.target.value.replace(/[^\d() -]/g, ""))}
              inputMode="tel"
            />
          </label>
        </div>

        <p style={styles.section}>Saúde e alimentação</p>
        <AvisoSaude deOutraPessoa />
        <label style={{ ...styles.checkRow, marginTop: 8 }}>
          <input
            type="checkbox"
            style={styles.checkbox}
            checked={form.hasAllergyMedication}
            onChange={event => set("hasAllergyMedication", event.target.checked)}
          />
          <span>Tem alergia ou usa medicação contínua</span>
        </label>
        {form.hasAllergyMedication && (
          <textarea
            style={{ ...styles.input, marginTop: 8, minHeight: 64 }}
            value={form.allergyMedicationDetails}
            onChange={event => set("allergyMedicationDetails", event.target.value)}
            placeholder="Quais?"
            maxLength={500}
          />
        )}
        <label style={{ ...styles.checkRow, marginTop: 10 }}>
          <input
            type="checkbox"
            style={styles.checkbox}
            checked={form.hasDietaryRestriction}
            onChange={event => set("hasDietaryRestriction", event.target.checked)}
          />
          <span>Tem restrição alimentar</span>
        </label>
        {form.hasDietaryRestriction && (
          <textarea
            style={{ ...styles.input, marginTop: 8, minHeight: 64 }}
            value={form.dietaryRestrictionDetails}
            onChange={event => set("dietaryRestrictionDetails", event.target.value)}
            placeholder="Qual?"
            maxLength={500}
          />
        )}

        {isNew && (
          <div style={styles.consent}>
            <label style={styles.checkRow}>
              <input
                type="checkbox"
                style={styles.checkbox}
                checked={authorized}
                onChange={event => setAuthorized(event.target.checked)}
              />
              <span>
                Declaro que tenho autorização desta pessoa para cadastrar os dados dela e fazer
                inscrições por ela. Se ela for menor de idade, sou o responsável legal ou tenho
                autorização dele.
              </span>
            </label>
          </div>
        )}

        {error && (
          <div style={styles.error} role="alert">
            {error}
          </div>
        )}

        <div style={styles.actions}>
          <button
            type="button"
            style={{ ...styles.primary, ...(canSave ? {} : styles.off) }}
            disabled={!canSave}
            onClick={() => onSave(form, cpf, authorized)}
          >
            {isBusy ? "Salvando..." : isNew ? "Cadastrar" : "Salvar"}
          </button>
          <button type="button" style={styles.ghost} onClick={onCancel} disabled={isBusy}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
};

export default DependenteFormModal;
