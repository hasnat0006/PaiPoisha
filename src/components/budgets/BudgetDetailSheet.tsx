// Budget detail sheet: shows budget progress, category breakdown, all matching entries, and an Edit action.
"use client";

import { ChevronRight, Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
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
const TEXT = {
  ok: "text-green-700 dark:text-green-400",
  near: "text-amber-700 dark:text-amber-400",
  over: "text-red-600 dark:text-red-400",
} as const;
const BADGE = {
  ok: "bg-green-600/12 text-green-700 dark:bg-green-500/15 dark:text-green-400",
  near: "bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  over: "bg-red-600/12 text-red-600 dark:bg-red-500/20 dark:text-red-400",
} as const;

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
  const format = useFormatter();
  const { locale, banglaDigits } = useLocale();
  const { formatMoney } = useMoney();
  const router = useRouter();
  const openEntry = useOpenEntry();
  const line = useBudgetLine();
  const titleOf = useBudgetTitle();

  if (!row) return null;
  const { name, subtitle, icon, color } = titleOf(row, data.categories);
  const { status, ratio } = row.progress;
  const usedPct = Math.round(ratio * 100);
  const num = (v: string | number) => (banglaDigits ? toBanglaDigits(String(v)) : String(v));
  const entries = budgetEntries(data, row, period);
  const shares = sharePercents(row.breakdown.map((b) => b.spent));
  const percent = (p: number, spent: number) => (p === 0 && spent > 0 ? `<${num(1)}%` : `${num(p)}%`);
  const periodLabel = format.dateTime(new Date(period.start), { month: "short", year: "numeric" });

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent
        className="mx-auto max-w-md border-border/80 [--drawer-bleed-background:var(--background)] data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-1rem)]"
        style={{ background: "var(--background)", backdropFilter: "none" }}
      >
        <DrawerHeader className="flex shrink-0 flex-row items-center justify-between gap-3 border-b border-border/70 px-4 pt-3 pb-3.5 text-left">
          <div className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <CategoryIcon name={icon} color={color} />
            <div className="min-w-0 flex-1">
              <DrawerTitle className="truncate text-lg font-semibold leading-tight">{name}</DrawerTitle>
              {subtitle && <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>}
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="min-h-11 shrink-0 gap-1.5 px-3.5"
            onClick={() => {
              onOpenChange(false);
              onEdit(row);
            }}
          >
            <Pencil className="size-4" aria-hidden />
            {tc("edit")}
          </Button>
        </DrawerHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {/* Summary hero card */}
          <section className="rounded-md border border-border/70 bg-muted/35 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                <span className="whitespace-nowrap text-2xl font-semibold tracking-tight tabular-nums">
                  {formatMoney(row.spent)}
                </span>
                <span className="whitespace-nowrap text-sm text-muted-foreground tabular-nums">
                  / {formatMoney(row.budget.limit_paisa)}
                </span>
              </div>
              <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${BADGE[status]}`}>
                {num(usedPct)}%
              </span>
            </div>
            <Progress
              value={Math.min(100, usedPct)}
              aria-label={name}
              className={`mt-3 [&_[data-slot=progress-track]]:h-2.5 ${BAR[status]}`}
            />
            <div className="mt-2.5 flex items-center justify-between gap-2 text-sm">
              <span className={`font-medium ${TEXT[status]}`}>{line(row)}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{periodLabel}</span>
            </div>
          </section>

          {/* Category breakdown card */}
          <section className="rounded-md border border-border/70 bg-muted/35 p-3.5">
            <h3 className="text-sm font-medium text-muted-foreground">{t("whereSpent")}</h3>
            {row.breakdown.length === 0 ? (
              <p className="py-5 text-center text-sm text-muted-foreground">{t("noSpending")}</p>
            ) : (
              <>
                <div className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-md" aria-hidden>
                  {row.breakdown.map((b) => {
                    const cat = data.categories.find((c) => c.id === b.categoryId);
                    return (
                      <span
                        key={b.categoryId}
                        className="h-full min-w-1 basis-0"
                        style={{ flexGrow: b.spent, background: cat?.color ?? "#94a3b8" }}
                      />
                    );
                  })}
                </div>
                <ul className="mt-2 divide-y divide-border/60">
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
                          className="flex min-h-12 w-full items-center gap-2.5 rounded-md px-1 py-2 text-left transition-colors active:bg-muted/70"
                        >
                          <CategoryIcon name={cat?.icon ?? "circle-ellipsis"} color={cat?.color} small />
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">
                            {cat ? categoryName(cat, locale) : ""}
                          </span>
                          <span className="whitespace-nowrap text-sm font-semibold tabular-nums">
                            {formatMoney(b.spent)}
                          </span>
                          <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
                            {percent(shares[i], b.spent)}
                          </span>
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          {/* All matching transactions */}
          {entries.length > 0 && (
            <section className="[&_ul]:border-border/70 [&_ul]:bg-muted/35">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-medium text-muted-foreground">{t("entriesTitle")}</h3>
                  <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                    {num(entries.length)}
                  </span>
                </div>
                <Link
                  href={
                    row.categoryIds?.length === 1
                      ? `/transactions/?period=${period.key}&category=${row.categoryIds[0]}`
                      : `/transactions/?period=${period.key}&type=expense`
                  }
                  onClick={() => onOpenChange(false)}
                  className="flex min-h-11 items-center gap-0.5 text-sm font-medium text-brand"
                >
                  {tc("seeAll")}
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              </div>
              <EntryList
                entries={entries}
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
