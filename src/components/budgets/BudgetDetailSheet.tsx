// Budget detail sheet: shows where the budget was spent (category breakdown + matching entries) and an Edit action.
"use client";

import { Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CategoryIcon } from "@/components/entries/CategoryIcon";
import { EntryList } from "@/components/entries/EntryList";
import { useOpenEntry } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Progress } from "@/components/ui/progress";
import { budgetEntries, type BudgetRow } from "@/features/budgets/budgetRows";
import type { EntriesData } from "@/features/entries/useEntries";
import { useLocale, useMoney } from "@/i18n/provider";
import { categoryName } from "@/lib/entries";
import { toBanglaDigits } from "@/lib/money";
import type { Period } from "@/lib/period";
import { sharePercents } from "@/lib/totals";
import { useBudgetLine, useBudgetTitle } from "./BudgetBar";

const BAR = {
  ok: "[&_[data-slot=progress-indicator]]:bg-green-600 dark:[&_[data-slot=progress-indicator]]:bg-green-500",
  near: "[&_[data-slot=progress-indicator]]:bg-amber-500",
  over: "[&_[data-slot=progress-indicator]]:bg-red-600 dark:[&_[data-slot=progress-indicator]]:bg-red-500",
} as const;
const TEXT = { ok: "text-muted-foreground", near: "text-amber-700 dark:text-amber-400", over: "text-red-600 dark:text-red-400" } as const;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: BudgetRow | null;
  period: Period;
  data: EntriesData;
  onEdit: (row: BudgetRow) => void;
}

export function BudgetDetailSheet({ open, onOpenChange, row, period, data, onEdit }: Props) {
  const t = useTranslations("budgets");
  const tc = useTranslations("common");
  const { locale, banglaDigits } = useLocale();
  const { formatMoney } = useMoney();
  const router = useRouter();
  const openEntry = useOpenEntry();
  const line = useBudgetLine();
  const titleOf = useBudgetTitle();

  if (!row) return null;
  const { name, subtitle } = titleOf(row, data.categories);
  const { status, ratio } = row.progress;
  const entries = budgetEntries(data, row, period);
  const shares = sharePercents(row.breakdown.map((b) => b.spent));
  const percent = (p: number, spent: number) => {
    const s = p === 0 && spent > 0 ? "<1%" : `${p}%`;
    return banglaDigits ? toBanglaDigits(s) : s;
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-w-md data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-1rem)]">
        <DrawerHeader className="flex shrink-0 flex-row items-center justify-between gap-2 text-left">
          <div className="min-w-0 flex-1">
            <DrawerTitle className="truncate text-lg">{name}</DrawerTitle>
            {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="min-h-10 shrink-0 gap-1.5"
            onClick={() => {
              onOpenChange(false);
              onEdit(row);
            }}
          >
            <Pencil className="size-4" aria-hidden />
            {tc("edit")}
          </Button>
        </DrawerHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 pt-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <section className="rounded-xl border p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-base font-semibold tabular-nums">
                {formatMoney(row.spent)} / {formatMoney(row.budget.limit_paisa)}
              </span>
              <span className={`text-sm ${TEXT[status]}`}>{line(row)}</span>
            </div>
            <Progress value={Math.min(100, Math.round(ratio * 100))} aria-label={name} className={`mt-2 ${BAR[status]}`} />
          </section>

          <section className="rounded-xl border p-3">
            <h3 className="text-sm font-medium text-muted-foreground">{t("whereSpent")}</h3>
            {row.breakdown.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">{t("noSpending")}</p>
            ) : (
              <>
                <div className="mt-2.5 flex h-3 gap-0.5 overflow-hidden rounded-md" aria-hidden>
                  {row.breakdown.map((b) => {
                    const cat = data.categories.find((c) => c.id === b.categoryId);
                    return <span key={b.categoryId} className="h-full min-w-1 basis-0" style={{ flexGrow: b.spent, background: cat?.color ?? "#94a3b8" }} />;
                  })}
                </div>
                <ul className="mt-2 divide-y">
                  {row.breakdown.map((b, i) => {
                    const cat = data.categories.find((c) => c.id === b.categoryId);
                    return (
                      <li key={b.categoryId}>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenChange(false);
                            router.push(`/transactions/?period=${period.key}&category=${b.categoryId}`);
                          }}
                          className="flex min-h-11 w-full items-center gap-2.5 py-2 text-left"
                        >
                          <CategoryIcon name={cat?.icon ?? "circle-ellipsis"} color={cat?.color} small />
                          <span className="min-w-0 flex-1 truncate text-sm">{cat ? categoryName(cat, locale) : ""}</span>
                          <span className="whitespace-nowrap text-sm font-semibold tabular-nums">{formatMoney(b.spent)}</span>
                          <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">{percent(shares[i], b.spent)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          {entries.length > 0 && (
            <section>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-sm font-medium text-muted-foreground">{t("entriesTitle")}</h3>
                <Link
                  href={row.categoryIds?.length === 1 ? `/transactions/?period=${period.key}&category=${row.categoryIds[0]}` : `/transactions/?period=${period.key}&type=expense`}
                  onClick={() => onOpenChange(false)}
                  className="flex min-h-10 items-center text-sm text-primary"
                >
                  {tc("seeAll")}
                </Link>
              </div>
              <EntryList
                entries={entries.slice(0, 10)}
                data={data}
                onOpen={(e) => {
                  onOpenChange(false);
                  openEntry(e);
                }}
              />
            </section>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
