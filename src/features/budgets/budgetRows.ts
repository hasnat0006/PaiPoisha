/** Budget rows for one period: limit, spent, category breakdown and progress, Overall first. */
import type { Budget, Transaction } from "@/db/types";
import { activeBudgets, budgetCategoryIds, budgetProgress, type Progress } from "@/lib/budgets";
import type { EntryFields } from "@/lib/entries";
import { getPeriod, inPeriod, type Period } from "@/lib/period";
import { periodTotals, spendingByCategory, totalsCtx } from "@/lib/totals";
import type { EntriesData } from "../entries/useEntries";

export interface BudgetCategoryBreakdown {
  categoryId: string;
  spent: number;
}

export interface BudgetRow {
  budget: Budget;
  spent: number;
  progress: Progress;
  categoryIds: string[] | null; // null = Overall
  breakdown: BudgetCategoryBreakdown[];
}

export function budgetRows(data: EntriesData, period: Period, now = new Date()): BudgetRow[] {
  const ctx = totalsCtx(data.categories);
  const txs = data.entries.filter((t) => inPeriod(t.occurred_at, period));
  const allByCat = spendingByCategory(txs, ctx);
  const byCat = new Map(allByCat.map((r) => [r.categoryId, r.spent]));
  const overall = periodTotals(txs, ctx).spent;
  const order = new Map(data.categories.map((c, i) => [c.id, i]));

  const rows: BudgetRow[] = [];
  for (const budget of activeBudgets(data.budgets, period.key)) {
    const rawCats = budgetCategoryIds(budget);
    if (rawCats === null) {
      rows.push({
        budget,
        spent: overall,
        progress: budgetProgress(overall, budget.limit_paisa, period, now),
        categoryIds: null,
        breakdown: allByCat,
      });
      continue;
    }
    const validCats = rawCats.filter((id) => order.has(id));
    if (validCats.length === 0) continue; // skip budgets whose categories were all deleted
    const spent = validCats.reduce((s, id) => s + (byCat.get(id) ?? 0), 0);
    const breakdown = validCats
      .map((categoryId) => ({ categoryId, spent: byCat.get(categoryId) ?? 0 }))
      .filter((x) => x.spent > 0)
      .sort((a, b) => b.spent - a.spent);
    rows.push({
      budget,
      spent,
      progress: budgetProgress(spent, budget.limit_paisa, period, now),
      categoryIds: validCats,
      breakdown,
    });
  }

  return rows.sort((a, b) => {
    if (a.categoryIds === null) return -1;
    if (b.categoryIds === null) return 1;
    if (a.categoryIds.length !== b.categoryIds.length) return b.categoryIds.length - a.categoryIds.length;
    return (order.get(a.categoryIds[0]) ?? 0) - (order.get(b.categoryIds[0]) ?? 0);
  });
}

/** Transactions in `period` that count toward `row`. */
export function budgetEntries(data: EntriesData, row: BudgetRow, period: Period): Transaction[] {
  const { adjustmentId, feesId, savingsIds } = totalsCtx(data.categories);
  const inP = data.entries.filter((t) => inPeriod(t.occurred_at, period));
  if (row.categoryIds === null) {
    return inP.filter(
      (t) =>
        (t.type === "expense" && t.category_id !== adjustmentId && !(t.category_id && savingsIds?.has(t.category_id))) ||
        (t.type === "transfer" && t.fee_paisa > 0),
    );
  }
  const set = new Set(row.categoryIds);
  return inP.filter(
    (t) =>
      (t.type === "expense" && t.category_id !== null && set.has(t.category_id)) ||
      (t.type === "transfer" && t.fee_paisa > 0 && feesId !== undefined && set.has(feesId)),
  );
}

/**
 * After saving an entry: the budget it touches (its category, a multi-category budget, or Overall) that is now near or over
 * the limit, worst first; null if none. `row` is the saved entry, `editingId` the entry it replaced.
 */
export function budgetAlert(data: EntriesData, row: EntryFields, editingId?: string, now = new Date()): BudgetRow | null {
  if (row.type === "income" || (row.type === "transfer" && row.fee_paisa === 0)) return null;
  const { feesId, savingsIds } = totalsCtx(data.categories);
  if (row.type === "expense" && row.category_id && savingsIds?.has(row.category_id)) return null;
  const entries = [...data.entries.filter((t) => t.id !== editingId), row as Transaction];
  const hit = (r: BudgetRow) =>
    r.categoryIds === null ||
    (row.category_id !== null && r.categoryIds.includes(row.category_id)) ||
    (row.fee_paisa > 0 && feesId !== undefined && r.categoryIds.includes(feesId));
  return (
    budgetRows({ ...data, entries }, getPeriod(row.occurred_at, data.startDay), now)
      .filter((r) => r.progress.status !== "ok" && hit(r))
      .sort((a, b) => b.progress.ratio - a.progress.ratio)[0] ?? null
  );
}
