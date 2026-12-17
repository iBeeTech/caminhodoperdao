import { RegistrationPayment, authorizedRequest, messageForError } from "./api";

/**
 * Dependentes (migration 046): pessoas que a conta cadastra e inscreve —
 * a mãe, os avós, quem não consegue se inscrever sozinho.
 *
 * Cada dependente inscrito é uma inscrição comum: vaga, número, QR e PIX
 * próprios. Ver `functions/_utils/dependents.ts`.
 */

export interface DependentTransfer {
  toName: string;
  status: "PENDENTE" | "LIBERADA";
  isDonation: boolean;
  /** Só existe depois de liberada. */
  code: string | null;
}

export interface DependentRegistration {
  id: string;
  status: "PENDING" | "PAID" | "CANCELED";
  registrationNumber: string | null;
  sleepAtMonastery: boolean;
  createdAt: string;
  paidAt: string | null;
  payment: RegistrationPayment | null;
  /** Token do QR de credenciamento. Só com a inscrição PAGA. */
  checkinToken: string | null;
  transfer: DependentTransfer | null;
}

/** O formulário do dependente. O CPF vai à parte, só no cadastro. */
export interface DependentForm {
  name: string;
  dateOfBirth: string;
  gender: string;
  phone: string;
  sameAddressAsOwner: boolean;
  cep: string;
  address: string;
  number: string;
  complement: string;
  city: string;
  state: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  hasAllergyMedication: boolean;
  allergyMedicationDetails: string;
  hasDietaryRestriction: boolean;
  dietaryRestrictionDetails: string;
}

export interface Dependent extends DependentForm {
  id: string;
  /** "123.***.***-09". O CPF inteiro nunca volta para o navegador. */
  cpfMasked: string | null;
  age: number | null;
  isMinor: boolean;
  registration: DependentRegistration | null;
}

export interface MyDependents {
  eventYear: number;
  walk: string;
  walkLabel: string;
  opensAt: number;
  closesAt: number | null;
  isOpen: boolean;
  isClosed: boolean;
  spotsLeft: number;
  monasteryOffered: boolean;
  priceCents: number | null;
  monasteryPriceCents: number | null;
  maxDependents: number;
  owner: { hasAddress: boolean; hasPhone: boolean; name: string };
  dependents: Dependent[];
}

export const EMPTY_DEPENDENT: DependentForm = {
  name: "",
  dateOfBirth: "",
  gender: "",
  phone: "",
  sameAddressAsOwner: true,
  cep: "",
  address: "",
  number: "",
  complement: "",
  city: "",
  state: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
  hasAllergyMedication: false,
  allergyMedicationDetails: "",
  hasDietaryRestriction: false,
  dietaryRestrictionDetails: "",
};

export function formFromDependent(dep: Dependent): DependentForm {
  const { id, cpfMasked, age, isMinor, registration, ...form } = dep;
  void id;
  void cpfMasked;
  void age;
  void isMinor;
  void registration;
  return form;
}

export function fetchDependents(): Promise<MyDependents> {
  return authorizedRequest<MyDependents>("/api/me/dependentes");
}

export function createDependent(input: {
  dependent: DependentForm;
  cpf: string;
  confirmsAuthorization: boolean;
}): Promise<{ dependent: Dependent }> {
  return authorizedRequest("/api/me/dependentes", { method: "POST", body: JSON.stringify(input) });
}

export function updateDependent(id: string, dependent: DependentForm): Promise<{ dependent: Dependent }> {
  return authorizedRequest(`/api/me/dependentes/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ dependent }),
  });
}

export function removeDependent(id: string): Promise<{ removed: boolean }> {
  return authorizedRequest(`/api/me/dependentes/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export interface DependentRegistrationResult {
  dependentId: string;
  name: string | null;
  ok: boolean;
  error?: string;
  registrationId?: string;
  payment?: RegistrationPayment | null;
  paymentError?: string | null;
}

export function registerDependents(input: {
  people: { dependentId: string; sleepAtMonastery: boolean }[];
  acceptsTerms: boolean;
  confirmsAuthorization: boolean;
}): Promise<{ results: DependentRegistrationResult[] }> {
  return authorizedRequest("/api/me/dependentes/inscricoes", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function requestDependentPayment(id: string): Promise<{
  payment: RegistrationPayment | null;
  paymentError: string | null;
}> {
  return authorizedRequest(`/api/me/dependentes/${encodeURIComponent(id)}/pagamento`, { method: "POST" });
}

export function cancelDependentRegistration(
  id: string
): Promise<{ canceled: boolean; refundRequested: boolean }> {
  return authorizedRequest(`/api/me/dependentes/${encodeURIComponent(id)}/cancelar`, {
    method: "POST",
    body: "{}",
  });
}

export function dependentTransferAction(
  id: string,
  input: { action: "create" | "release" | "cancel"; toName?: string; isDonation?: boolean }
): Promise<{ status: string; code?: string | null }> {
  return authorizedRequest(`/api/me/dependentes/${encodeURIComponent(id)}/transferir`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** Mensagens dos erros que só existem aqui; o resto cai no `messageForError`. */
export function dependentErrorMessage(error: unknown): string {
  const map: Record<string, string> = {
    authorization_not_confirmed:
      "Marque a declaração de que você tem autorização da pessoa para cadastrá-la e inscrevê-la.",
    invalid_dependent_name: "Escreva o nome completo da pessoa.",
    missing_address: "Preencha CEP, endereço, cidade e estado da pessoa (ou marque que mora com você).",
    missing_emergency_name: "Escreva o nome do contato de emergência.",
    dependent_is_owner: "Esse CPF é o seu. A sua inscrição é feita no cartão da sua inscrição, acima.",
    dependent_already_exists: "Essa pessoa já está na sua lista.",
    too_many_dependents: "Você chegou ao limite de 10 pessoas cadastradas.",
    dependent_not_found: "Essa pessoa não está mais na sua lista. Atualize a página.",
    dependent_has_registration: "Essa pessoa tem inscrição ativa. Cancele a inscrição antes de removê-la.",
    already_registered: "Você já inscreveu essa pessoa nesta caminhada.",
    cpf_already_registered:
      "Essa pessoa já tem inscrição nesta caminhada (feita por ela mesma ou por outra pessoa).",
    late_payment_in_review:
      "Essa pessoa tem um pagamento em conferência com a organização. Fale com a organização antes de inscrevê-la de novo.",
    owner_address_missing:
      "Para usar \"mora comigo\", complete o seu endereço no seu cadastro (Perfil).",
    phone_missing: "Informe um telefone da pessoa ou complete o seu telefone no seu cadastro.",
    sold_out: "As vagas acabaram.",
    invalid_people: "Escolha pelo menos uma pessoa.",
    registration_changed: "A inscrição mudou enquanto você cancelava. Atualize a página.",
    transfer_already_open: "Já existe uma transferência aberta para esta vaga.",
    no_active_registration: "Essa pessoa não tem inscrição ativa nesta caminhada.",
  };
  if (error instanceof Error && map[error.message]) return map[error.message];
  return messageForError(error);
}
