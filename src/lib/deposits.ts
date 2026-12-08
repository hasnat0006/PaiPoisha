/**
 * Pure DPS & FDR calculations (no React).
 * All money values are integer paisa; interest rates are integer basis points (850 = 8.50%).
 */
import type { Deposit } from "@/db/types";
import { toAsciiDigits, type Paisa } from "./money";

type DepositCalc = Pick<
  Deposit,
  "kind" | "principal_paisa" | "installment_paisa" | "interest_bps" | "tenure_months" | "installments_paid" | "maturity_amount_paisa"
>;

/** Total principal deposited so far (in paisa). */
export function depositTotalPaid(d: Pick<DepositCalc, "kind" | "principal_paisa" | "installment_paisa" | "installments_paid">): Paisa {
  return d.kind === "fdr" ? d.principal_paisa : d.installment_paisa * d.installments_paid;
}

/** Total principal expected over the full tenure (in paisa). */
export function depositTargetPrincipal(d: Pick<DepositCalc, "kind" | "principal_paisa" | "installment_paisa" | "tenure_months">): Paisa {
  return d.kind === "fdr" ? d.principal_paisa : d.installment_paisa * d.tenure_months;
}

/**
 * Estimated maturity value (in paisa). Uses the bank-quoted override if provided;
 * otherwise computes simple annual profit for FDR or standard monthly-installment profit for DPS.
 */
export function estimateMaturityPaisa(
  d: Pick<DepositCalc, "kind" | "principal_paisa" | "installment_paisa" | "interest_bps" | "tenure_months" | "maturity_amount_paisa">,
): Paisa {
  if (d.maturity_amount_paisa !== null) return d.maturity_amount_paisa;
  if (d.kind === "fdr") {
    const profit = Math.round((d.principal_paisa * d.interest_bps * d.tenure_months) / (12 * 10_000));
    return d.principal_paisa + profit;
  }
  const n = d.tenure_months;
  const principal = d.installment_paisa * n;
  const profit = Math.round((d.installment_paisa * n * (n + 1) * d.interest_bps) / (2 * 12 * 10_000));
  return principal + profit;
}

/** Parse a percentage string like "8.5" or "৮.৫" into basis points (850). Returns null if invalid. */
export function parseBps(raw: string): number | null {
  const s = toAsciiDigits(raw).trim();
  if (!s) return 0;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  const bps = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return bps >= 0 && bps <= 100_000 ? bps : null;
}

/** Format basis points into a plain input string (e.g. 850 -> "8.5", 800 -> "8"). */
export function bpsToInput(bps: number): string {
  if (bps === 0) return "";
  const whole = Math.floor(bps / 100);
  const rem = bps % 100;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(2, "0").replace(/0+$/, "")}`;
}

/** Add `months` to a YYYY-MM-DD string, clamping day-of-month to the target month's length. */
export function addMonthsIsoDate(startDate: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate);
  if (!m) return startDate;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const targetMonth = mo + months;
  const targetYear = y + Math.floor(targetMonth / 12);
  const normMonth = ((targetMonth % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDay);
  return `${String(targetYear).padStart(4, "0")}-${String(normMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

/** Whole calendar days from today (Dhaka UTC+6) to `dateStr` (negative if in the past). */
export function daysUntilDate(dateStr: string, now = new Date()): number {
  const dhakaNow = new Date(now.getTime() + 6 * 3_600_000);
  const todayUtc = Date.UTC(dhakaNow.getUTCFullYear(), dhakaNow.getUTCMonth(), dhakaNow.getUTCDate());
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!m) return 0;
  const targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function dpsProgress(d: Pick<Deposit, "installments_paid" | "tenure_months">): { paid: number; total: number; ratio: number } {
  const total = Math.max(1, d.tenure_months);
  const paid = Math.max(0, d.installments_paid);
  return { paid, total, ratio: Math.min(1, paid / total) };
}
