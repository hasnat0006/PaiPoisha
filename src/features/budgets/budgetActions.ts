/**
 * Budget writes (spec §5). Budgets are copied forward at read time; the first edit in a
 * month that has no rows of its own copies the carried-over rows into it first, so
 * changing November never changes October.
 */
import { db } from "@/db/db";
import { insertRow, newId, updateRow } from "@/db/repo";
import type { Budget } from "@/db/types";
import { budgetKey, budgetsFor } from "@/lib/budgets";
import { isValidAmount, type Paisa } from "@/lib/money";

export const BUDGET_NAME_MAX = 30;

/** Make sure `month` has its own rows (copies of the carried-over ones). Returns them. */
async function ownRows(month: string): Promise<Budget[]> {
  const all = await db.budgets.toArray();
  const { rows, fromMonth } = budgetsFor(all, month);
  if (fromMonth === month || fromMonth === null) return rows;
  const copies: Budget[] = [];
  for (const r of rows) {
    copies.push(
      await insertRow<Budget>("budgets", {
        category_id: r.category_id,
        category_ids: r.category_ids ?? null,
        name: r.name ?? null,
        name_en: r.name_en ?? null,
        name_bn: r.name_bn ?? null,
        group_id: r.group_id ?? null,
        month,
        limit_paisa: r.limit_paisa,
      }),
    );
  }
  return copies;
}

export interface SaveBudgetParams {
  month: string;
  limit: Paisa;
  categoryIds: string[] | null; // null = Overall
  name?: string | null;
  nameEn?: string | null;
  nameBn?: string | null;
  editing?: Budget | null;
}

/** Create or update a budget (Overall, single-category, or multi-category) in `month`. */
export async function saveBudget({ month, limit, categoryIds, name, nameEn, nameBn, editing }: SaveBudgetParams): Promise<void> {
  if (!isValidAmount(limit)) throw new Error("invalid-limit");
  const cleanIds = categoryIds && categoryIds.length > 0 ? [...new Set(categoryIds)] : null;
  const cleanEn = nameEn?.trim().slice(0, BUDGET_NAME_MAX) || null;
  const cleanBn = nameBn?.trim().slice(0, BUDGET_NAME_MAX) || null;
  const legacyFallback = name?.trim().slice(0, BUDGET_NAME_MAX) || null;
  const cleanName = cleanEn || cleanBn || legacyFallback || null;
  const legacyCatId = cleanIds && cleanIds.length === 1 ? cleanIds[0] : null;

  await db.transaction("rw", db.budgets, async () => {
    const rows = await ownRows(month);
    const matchKey = editing ? budgetKey(editing) : cleanIds === null ? "overall" : null;
    const existing = matchKey ? rows.find((b) => budgetKey(b) === matchKey) : undefined;
    if (existing) {
      await updateRow<Budget>("budgets", existing.id, {
        category_id: legacyCatId,
        category_ids: cleanIds,
        name: cleanName,
        name_en: cleanEn,
        name_bn: cleanBn,
        limit_paisa: limit,
      });
    } else {
      await insertRow<Budget>("budgets", {
        category_id: legacyCatId,
        category_ids: cleanIds,
        name: cleanName,
        name_en: cleanEn,
        name_bn: cleanBn,
        group_id: cleanIds === null ? null : newId(),
        month,
        limit_paisa: limit,
      });
    }
  });
}

/** Set (or change) the limit for a single category, or the overall budget (`categoryId` null), in `month`. */
export async function setBudget(month: string, categoryId: string | null, limit: Paisa): Promise<void> {
  if (!isValidAmount(limit)) throw new Error("invalid-limit");
  await db.transaction("rw", db.budgets, async () => {
    const rows = await ownRows(month);
    const existing = rows.find((b) => (categoryId === null ? b.category_id === null && !b.category_ids?.length : b.category_id === categoryId && (!b.category_ids || b.category_ids.length <= 1)));
    if (existing) {
      await updateRow<Budget>("budgets", existing.id, { limit_paisa: limit });
    } else {
      await insertRow<Budget>("budgets", {
        category_id: categoryId,
        category_ids: categoryId ? [categoryId] : null,
        name: null,
        name_en: null,
        name_bn: null,
        group_id: categoryId ? newId() : null,
        month,
        limit_paisa: limit,
      });
    }
  });
}

/**
 * Remove a budget from `month` onwards (earlier months keep it). The row stays with limit 0,
 * meaning "no budget": deleting it could leave the month empty and bring back last month's set.
 */
export async function removeBudget(month: string, target: string | null | Pick<Budget, "category_id" | "category_ids" | "group_id">): Promise<void> {
  const key = typeof target === "string" || target === null ? (target ?? "overall") : budgetKey(target);
  await db.transaction("rw", db.budgets, async () => {
    const rows = await ownRows(month);
    const row = rows.find((b) => (typeof target === "string" || target === null ? (target === null ? b.category_id === null && !b.category_ids?.length : b.category_id === target) : budgetKey(b) === key));
    if (row) await updateRow<Budget>("budgets", row.id, { limit_paisa: 0 });
  });
}
