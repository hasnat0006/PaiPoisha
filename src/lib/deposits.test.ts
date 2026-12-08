import { describe, expect, it } from "vitest";
import { addMonthsIsoDate, bpsToInput, daysUntilDate, depositTargetPrincipal, depositTotalPaid, dpsProgress, estimateMaturityPaisa, parseBps } from "./deposits";

describe("deposit calculations", () => {
  it("computes total paid and target principal for FDR and DPS", () => {
    const fdr = { kind: "fdr" as const, principal_paisa: 10_000_000, installment_paisa: 0, installments_paid: 0, tenure_months: 12 };
    expect(depositTotalPaid(fdr)).toBe(10_000_000);
    expect(depositTargetPrincipal(fdr)).toBe(10_000_000);

    const dps = { kind: "dps" as const, principal_paisa: 0, installment_paisa: 500_000, installments_paid: 6, tenure_months: 36 };
    expect(depositTotalPaid(dps)).toBe(3_000_000);
    expect(depositTargetPrincipal(dps)).toBe(18_000_000);
  });

  it("estimates maturity for FDR, DPS, and respects bank-quoted override", () => {
    // ৳1,00,000 FDR at 8.50% for 12 months => ৳1,08,500
    expect(
      estimateMaturityPaisa({
        kind: "fdr",
        principal_paisa: 10_000_000,
        installment_paisa: 0,
        interest_bps: 850,
        tenure_months: 12,
        maturity_amount_paisa: null,
      }),
    ).toBe(10_850_000);

    // ৳5,000/mo DPS at 8.00% for 12 months: principal ৳60,000 + profit 500000*12*13*800/(2*12*10000) = ৳2,600 => ৳62,600
    expect(
      estimateMaturityPaisa({
        kind: "dps",
        principal_paisa: 0,
        installment_paisa: 500_000,
        interest_bps: 800,
        tenure_months: 12,
        maturity_amount_paisa: null,
      }),
    ).toBe(6_260_000);

    // Override wins
    expect(
      estimateMaturityPaisa({
        kind: "fdr",
        principal_paisa: 10_000_000,
        installment_paisa: 0,
        interest_bps: 850,
        tenure_months: 12,
        maturity_amount_paisa: 11_000_000,
      }),
    ).toBe(11_000_000);
  });

  it("parses and formats basis points", () => {
    expect(parseBps("8.5")).toBe(850);
    expect(parseBps("8.75")).toBe(875);
    expect(parseBps("10")).toBe(1000);
    expect(parseBps("")).toBe(0);
    expect(parseBps("abc")).toBeNull();
    expect(bpsToInput(850)).toBe("8.5");
    expect(bpsToInput(800)).toBe("8");
    expect(bpsToInput(0)).toBe("");
  });

  it("adds months clamping month-end and counts days until maturity", () => {
    expect(addMonthsIsoDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsIsoDate("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonthsIsoDate("2026-11-15", 12)).toBe("2027-11-15");
    expect(daysUntilDate("2026-11-25", new Date("2026-11-20T12:00:00+06:00"))).toBe(5);
    expect(dpsProgress({ installments_paid: 6, tenure_months: 24 })).toEqual({ paid: 6, total: 24, ratio: 0.25 });
  });
});
