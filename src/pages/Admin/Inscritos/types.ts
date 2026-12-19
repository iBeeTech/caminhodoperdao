// Tipos compartilhados por /admin/inscritos e /admin/credenciamento. Vivem em
// arquivo próprio, e não no index da tela de inscritos, para o credenciamento
// não importar de quem o importa (ciclo).

export type Status = "PENDING" | "PAID" | "CANCELED";

export interface Registration {
  /** Edição a que a inscrição pertence (migration 025). Nulo em linha antiga. */
  event_year: number | null;
  /**
   * Caminhada (migration 040): "agosto" | "quaresma" | "advento". O arquivo de
   * 2026 (registrations_old) vem sempre como "agosto".
   */
  walk?: string | null;
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  status: Status;
  sleep_at_monastery: number;
  pernoite_granted: number;
  is_staff: number;
  date_of_birth: string | null;
  allergy_medication_details: string | null;
  dietary_restriction_details: string | null;
  city: string | null;
  /** Baixa do credenciamento. NULL = ainda não credenciado. UTC do SQLite. */
  checked_in_at: string | null;
  /** E-mail do admin que deu a baixa. */
  checked_in_by: string | null;
  /**
   * 1 = edição arquivada (registrations_old, migration 027). Somente leitura:
   * nenhuma ação de admin escreve nessa tabela. Ausente quando o endpoint é
   * chamado sem `include_archived=1` — é o caso do Credenciamento.
   */
  archived?: number;
  /**
   * Inscrição de dependente (migration 046): nome e e-mail da conta que
   * inscreveu. Null quando a própria pessoa se inscreveu.
   */
  registered_by_name?: string | null;
  registered_by_email?: string | null;
  /**
   * E-mail com o QR do credenciamento (migration 047). sent_at em ms; null =
   * ainda não saiu. attempts 0 = nunca tentado (inscrição paga antes da 047).
   */
  confirmation_email_sent_at?: number | null;
  confirmation_email_attempts?: number | null;
  confirmation_email_error?: string | null;
}

export interface Tshirt {
  name: string;
  email: string | null;
  status: Status;
}
