// One budget: name, optional category summary, spent / limit, a coloured bar and status line.
"use client";

import { useTranslations } from "next-intl";
import { CategoryIcon } from "@/components/entries/CategoryIcon";
import { Progress } from "@/components/ui/progress";
import type { EntriesData } from "@/features/entries/useEntries";
import type { BudgetRow } from "@/features/budgets/budgetRows";
import { useLocale, useMoney } from "@/i18n/provider";
import { budgetDisplayName } from "@/lib/budgets";
import { categoryName } from "@/lib/entries";
import { toBanglaDigits } from "@/lib/money";

const BAR = {
  ok: "[&_[data-slot=progress-indicator]]:bg-green-600 dark:[&_[data-slot=progress-indicator]]:bg-green-500",
  near: "[&_[data-slot=progress-indicator]]:bg-amber-500",
  over: "[&_[data-slot=progress-indicator]]:bg-red-600 dark:[&_[data-slot=progress-indicator]]:bg-red-500",
} as const;
const TEXT = { ok: "text-muted-foreground", near: "text-amber-700 dark:text-amber-400", over: "text-red-600 dark:text-red-400" } as const;

/** The status line, also used in the toast after saving an entry. */
export function useBudgetLine() {
  const t = useTranslations("budgets");
  const { formatMoney } = useMoney();
  const { banglaDigits } = useLocale();
  return ({ progress: p }: BudgetRow) => {
    if (p.status === "over") return t("over", { amount: formatMoney(-p.left) });
    if (p.status === "near" && p.daysLeft !== null) return t("leftDays", { amount: formatMoney(p.left), days: banglaDigits ? toBanglaDigits(String(p.daysLeft)) : p.daysLeft });
    return t("left", { amount: formatMoney(p.left) });
  };
}

/** Display title and category summary for a budget row. */
export function useBudgetTitle() {
  const t = useTranslations("budgets");
  const { locale, banglaDigits } = useLocale();
  return (row: BudgetRow, categories: EntriesData["categories"]) => {
    const custom = budgetDisplayName(row.budget, locale);
    const ids = row.categoryIds;
    if (ids === null) {
      return { name: custom || t("overall"), subtitle: null as string | null, icon: "piggy-bank", color: undefined as string | undefined };
    }
    const cats = ids.map((id) => categories.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => Boolean(c));
    if (cats.length === 1) {
      const c = cats[0];
      const catLabel = categoryName(c, locale);
      return { name: custom || catLabel, subtitle: custom && custom !== catLabel ? catLabel : null, icon: c.icon, color: c.color };
    }
    const firstTwo = cats.slice(0, 2).map((c) => categoryName(c, locale));
    const extra = cats.length - 2;
    const summary = extra > 0
      ? t("catSummaryMore", { names: firstTwo.join(", "), count: banglaDigits ? toBanglaDigits(String(extra)) : extra })
      : firstTwo.join(", ");
    return {
      name: custom || summary,
      subtitle: custom ? summary : null,
      icon: "layers",
      color: "#0284c7",
    };
  };
}

export function BudgetBar({ row, data, onClick }: { row: BudgetRow; data: EntriesData; onClick?: () => void }) {
  const { formatMoney } = useMoney();
  const line = useBudgetLine();
  const titleOf = useBudgetTitle();
  const { name, subtitle, icon, color } = titleOf(row, data.categories);
  const { status, ratio } = row.progress;

  return (
    <button type="button" onClick={onClick} disabled={!onClick} className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-100">
      <CategoryIcon name={icon} color={color} />
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-2 text-base">
          <span className="min-w-0 truncate font-medium">{name}</span>
          <span className="whitespace-nowrap text-sm tabular-nums">
            {formatMoney(row.spent)} / {formatMoney(row.budget.limit_paisa)}
          </span>
        </span>
        {subtitle && <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>}
        <Progress value={Math.min(100, Math.round(ratio * 100))} aria-label={name} className={`my-1.5 ${BAR[status]}`} />
        <span className={`block text-sm ${TEXT[status]}`}>{line(row)}</span>
      </span>
    </button>
  );
}
