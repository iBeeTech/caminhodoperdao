/// <reference types="@cloudflare/workers-types" />
import { describe, it, expect } from "vitest";

import { nextSequenceNumber } from "../../functions/_utils/registrationNumber";
import { resolveLatePayment } from "../../functions/_utils/latePayments";

interface Row {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
  registration_number: string | null;
  paid_at: number | null;
  late_payment_ref: string | null;
  late_payment_at: string | null;
  late_payment_resolution: string | null;
  late_payment_resolved_at: string | null;
  late_payment_resolved_by: string | null;
}

class FakeD1 {
  registrations: Row[] = [];
  payments: Array<{ correlation_id: string; provider_charge_id: string; amount_cents: number }> = [];
  refunds: any[] = [];
  /** Simula o INSERT do estorno falhando (createRefundRequest engole o erro). */
  refundFalha = false;

  prepare(q: string) {
    const db = this;
    return {
      a: [] as any[],
      bind(...a: any[]) {
        this.a = a;
        return this;
      },
      async first() {
        return db.first(q, this.a);
      },
      async run() {
        return db.run(q, this.a);
      },
      async all() {
        return { results: db.all(q, this.a) };
      },
    } as any;
  }

  private all(q: string, a: any[]) {
    if (q.includes("registration_number GLOB ?1")) {
      const re = new RegExp(
        "^" + String(a[0]).split("[0-9]*").map((p) => p.replace(/[-]/g, "\\-")).join("[0-9].*") + "$"
      );
      return this.registrations.filter((r) => r.registration_number && re.test(r.registration_number)).map((r) => ({ n: r.registration_number }));
    }
    return [];
  }

  private first(q: string, a: any[]) {
    if (q.includes("FROM registrations WHERE id = ?1") && q.includes("late_payment_ref")) {
      return this.registrations.find((r) => r.id === a[0]) ?? null;
    }
    if (q.startsWith("SELECT event_year, walk FROM registrations")) return { event_year: 2027, walk: "quaresma" };
    if (q.includes("FROM refund_requests WHERE type = 'inscricao' AND source_id = ?1")) {
      if (this.refundFalha) return null;
      return this.refunds.find((r) => r.type === "inscricao" && r.source_id === a[0]) ?? null;
    }
    if (q.includes("FROM payments")) {
      return this.payments.find((p) => p.correlation_id === a[0] || p.provider_charge_id === a[0]) ?? null;
    }
    return null;
  }

  private run(q: string, a: any[]) {
    if (q.includes("SET late_payment_resolution = ?1")) {
      const [resolution, at, by, id] = a;
      const row = this.registrations.find((r) => r.id === id && r.late_payment_at && !r.late_payment_resolved_at);
      if (!row) return { meta: { changes: 0 } };
      Object.assign(row, { late_payment_resolution: resolution, late_payment_resolved_at: at, late_payment_resolved_by: by });
      return { meta: { changes: 1 } };
    }
    if (q.includes("SET late_payment_resolution = NULL")) {
      const row = this.registrations.find((r) => r.id === a[0]);
      if (row) Object.assign(row, { late_payment_resolution: null, late_payment_resolved_at: null, late_payment_resolved_by: null });
      return { meta: { changes: 1 } };
    }
    if (q.includes("registration_number = ?2") && q.includes("status IN ('CANCELED')")) {
      const [paidAt, number, id] = a;
      const row = this.registrations.find((r) => r.id === id && !r.registration_number && r.status === "CANCELED");
      if (!row) return { meta: { changes: 0 } };
      Object.assign(row, { status: "PAID", registration_number: number, paid_at: row.paid_at ?? paidAt });
      return { meta: { changes: 1 } };
    }
    if (q.includes("INSERT OR IGNORE INTO refund_requests")) {
      const [id, type, source_id, name, phone, email, amount_cents] = a;
      if (this.refundFalha) throw new Error("D1_ERROR: falha simulada");
      if (!this.refunds.some((r) => r.type === type && r.source_id === source_id)) {
        this.refunds.push({ id, type, source_id, name, phone, email, amount_cents });
      }
      return { meta: { changes: 1 } };
    }
    return { meta: { changes: 0 } };
  }
}

function late(id: string, extra: Partial<Row> = {}): Row {
  return {
    id,
    name: id,
    email: `${id}@exemplo.com`,
    phone: "16999999999",
    status: "CANCELED",
    registration_number: null,
    paid_at: null,
    late_payment_ref: `REF-${id}`,
    late_payment_at: "2027-01-10T12:00:00.000Z",
    late_payment_resolution: null,
    late_payment_resolved_at: null,
    late_payment_resolved_by: null,
    ...extra,
  };
}

describe("número de inscrição", () => {
  it("usa o maior número da edição + 1, em cada sequência", async () => {
    const db = new FakeD1();
    db.registrations.push(
      late("a", { registration_number: "003-2027-Q" }),
      late("b", { registration_number: "001-2027" }),
      late("c", { registration_number: "S-007-2027-Q" }),
      late("d", { registration_number: "M-002-2027-Q" })
    );
    const d = db as unknown as D1Database;
    expect(await nextSequenceNumber(d, "", 2027, "quaresma")).toBe("004-2027-Q");
    expect(await nextSequenceNumber(d, "", 2027, "agosto")).toBe("002-2027");
    expect(await nextSequenceNumber(d, "S-", 2027, "quaresma")).toBe("S-008-2027-Q");
    expect(await nextSequenceNumber(d, "M-", 2027, "quaresma")).toBe("M-003-2027-Q");
    expect(await nextSequenceNumber(d, "", 2027, "advento")).toBe("001-2027-A");
  });
});

describe("conferência de pagamento depois do cancelamento", () => {
  it("reativar: inscrição volta a ser paga, com número, e não dá para decidir de novo", async () => {
    const db = new FakeD1();
    db.registrations.push(late("ana"), late("velha", { status: "PAID", registration_number: "001-2027-Q", late_payment_at: null }));
    const d = db as unknown as D1Database;

    const result = await resolveLatePayment(d, "ana", "reativar", "admin@exemplo.com");

    expect(result).toEqual({ ok: true, registrationNumber: "002-2027-Q" });
    expect(db.registrations[0].status).toBe("PAID");
    expect(db.registrations[0].late_payment_resolution).toBe("reativada");
    expect(await resolveLatePayment(d, "ana", "estornar", "admin@exemplo.com")).toEqual({
      ok: false,
      error: "already_resolved",
    });
    expect(db.refunds).toHaveLength(0);
  });

  it("estornar: cria o estorno com o valor da cobrança e a inscrição continua cancelada", async () => {
    const db = new FakeD1();
    db.registrations.push(late("ana"));
    db.payments.push({ correlation_id: "REF-ana", provider_charge_id: "REF-ana", amount_cents: 8000 });

    const result = await resolveLatePayment(db as unknown as D1Database, "ana", "estornar", "admin@exemplo.com");

    expect(result).toEqual({ ok: true });
    expect(db.registrations[0].status).toBe("CANCELED");
    expect(db.registrations[0].late_payment_resolution).toBe("estorno");
    expect(db.refunds).toEqual([
      expect.objectContaining({ type: "inscricao", source_id: "ana:REF-ana", amount_cents: 8000 }),
    ]);
  });

  it("se o estorno não for criado, o caso continua na conferência", async () => {
    const db = new FakeD1();
    db.registrations.push(late("ana"));
    db.refundFalha = true;

    const result = await resolveLatePayment(db as unknown as D1Database, "ana", "estornar", "admin@exemplo.com");

    expect(result).toEqual({ ok: false, error: "refund_failed" });
    expect(db.registrations[0].late_payment_resolved_at).toBeNull();
  });

  it("recusa inscrição que não está na conferência", async () => {
    const db = new FakeD1();
    db.registrations.push(late("ana", { late_payment_at: null }));
    expect(await resolveLatePayment(db as unknown as D1Database, "ana", "reativar", "x")).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});
