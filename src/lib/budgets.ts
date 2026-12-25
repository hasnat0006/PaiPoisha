/**
 * Budgets (spec §5, money-rules skill). A month with no budget rows of its own uses the
 * latest earlier month's rows (read-time copy-forward; nothing is written automatically).
 * Progress uses period Spent: expenses + transfer fees (under "fees"), never transfer amounts.
 */
import type { Budget } from "@/db/types";
import type { Paisa } from "./money";

type B = Pick<Budget, "category_id" | "month" | "limit_paisa" | "deleted_at" | "updated_at"> & {
  category_ids?: string[] | null;
  group_id?: string | null;
};

/** Display name for a budget in `locale`, falling back across bilingual and legacy `name`. */
export function budgetDisplayName(
  b: Pick<Budget, "name"> & { name_en?: string | null; name_bn?: string | null },
  locale: "bn" | "en",
): string | null {
  const first = locale === "bn" ? b.name_bn : b.name_en;
  const second = locale === "bn" ? b.name_en : b.name_bn;
  return (first?.trim() || second?.trim() || b.name?.trim() || null);
}

/** Category IDs covered by a budget, or null for the Overall budget. */
export function budgetCategoryIds(b: Pick<B, "category_id" | "category_ids">): string[] | null {
  if (b.category_ids && b.category_ids.length > 0) return b.category_ids;
  if (b.category_id !== null) return [b.category_id];
  return null;
}

/** Stable identity key across months and devices for deduplication. */
export function budgetKey(b: Pick<B, "category_id" | "category_ids" | "group_id">): string {
  if (b.group_id) return b.group_id;
  if (b.category_ids && b.category_ids.length > 0) return b.category_ids.join(",");
  return b.category_id ?? "overall";
}

/** The budgets that apply to `monthKey`, and the month they come from (null if none). */
export function budgetsFor<T extends B>(budgets: T[], monthKey: string): { rows: T[]; fromMonth: string | null } {
  const live = budgets.filter((b) => !b.deleted_at && b.month <= monthKey);
  const fromMonth = live.reduce<string | null>((m, b) => (m === null || b.month > m ? b.month : m), null);
  // Two phones can each copy a month forward before syncing: keep one row per budget group/category, the newest.
  const newest = new Map<string, T>();
  for (const b of live) {
    const key = budgetKey(b);
    const kept = newest.get(key);
    if (b.month === fromMonth && (!kept || b.updated_at > kept.updated_at)) newest.set(key, b);
  }
  return { rows: [...newest.values()], fromMonth };
}

/** The budgets the user sees for a month: limit 0 means "removed". */
export const activeBudgets = <T extends B>(budgets: T[], monthKey: string): T[] =>
  budgetsFor(budgets, monthKey).rows.filter((b) => b.limit_paisa > 0);

export type BudgetStatus = "ok" | "near" | "over";

export interface Progress {
  ratio: number; // spent ÷ limit (may be > 1)
  status: BudgetStatus; // ok < 75%, near 75–99%, over ≥ 100%
  left: Paisa; // limit − spent (negative = over)
  daysLeft: number | null; // days to go, counting today; null if the period isn't the current one
}

const DAY_MS = 86_400_000;

export function budgetProgress(spent: Paisa, limit: Paisa, period: { start: string; end: string }, now: Date): Progress {
  const ratio = limit > 0 ? spent / limit : 0;
  const status: BudgetStatus = ratio >= 1 ? "over" : ratio >= 0.75 ? "near" : "ok";
  const t = now.getTime();
  const start = new Date(period.start).getTime();
  const end = new Date(period.end).getTime();
  const current = t >= start && t < end;
  // Periods start at Dhaka midnight, so whole days to the end, rounded up, include today.
  return { ratio, status, left: limit - spent, daysLeft: current ? Math.ceil((end - t) / DAY_MS) : null };
}
