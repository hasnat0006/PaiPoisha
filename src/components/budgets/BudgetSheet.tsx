// Set, change or remove a budget for the shown month: Overall, one category, or multiple categories.
"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ConfirmDelete } from "@/components/common/ConfirmDelete";
import { notify } from "@/components/common/notify";
import { CategoryIcon } from "@/components/entries/CategoryIcon";
import { ChipGroup } from "@/components/entries/ChipGroup";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import type { Budget } from "@/db/types";
import { BUDGET_NAME_MAX, removeBudget, saveBudget } from "@/features/budgets/budgetActions";
import type { EntriesData } from "@/features/entries/useEntries";
import { useLocale } from "@/i18n/provider";
import { budgetCategoryIds } from "@/lib/budgets";
import { categoryName, paisaToInput } from "@/lib/entries";
import { isValidAmount, parseAmount } from "@/lib/money";
import { isSavingsKey } from "@/lib/totals";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Budget | null;
  month: string;
  data: EntriesData;
  hasOverall: boolean;
}

type Scope = "overall" | "categories";

export function BudgetSheet(props: Props) {
  const t = useTranslations("budgets");
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent className="mx-auto max-w-md data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-1rem)]">
        <DrawerHeader className="shrink-0 text-left">
          <DrawerTitle className="text-lg">{props.editing ? t("editTitle") : t("addTitle")}</DrawerTitle>
        </DrawerHeader>
        <BudgetForm key={props.editing?.id ?? "new"} {...props} />
      </DrawerContent>
    </Drawer>
  );
}

function BudgetForm({ editing, month, data, hasOverall, onOpenChange }: Props) {
  const t = useTranslations("budgets");
  const tc = useTranslations("common");
  const { locale } = useLocale();
  const initialCats = editing ? budgetCategoryIds(editing) : null;
  const initialScope: Scope = editing ? (initialCats === null ? "overall" : "categories") : hasOverall ? "categories" : "overall";
  const legacyName = editing && !editing.name_bn && !editing.name_en ? (editing.name ?? "") : "";
  const legacyIsBn = /[\u0980-\u09FF]/.test(legacyName);

  const [scope, setScope] = useState<Scope>(initialScope);
  const [selected, setSelected] = useState<string[]>(initialCats ?? []);
  const [nameBn, setNameBn] = useState(editing?.name_bn ?? (legacyIsBn ? legacyName : ""));
  const [nameEn, setNameEn] = useState(editing?.name_en ?? (!legacyIsBn ? legacyName : ""));
  const [amount, setAmount] = useState(editing ? paisaToInput(editing.limit_paisa) : "");
  const [error, setError] = useState<"categories" | "name" | "limit" | null>(null);

  const expenseCategories = data.categories.filter(
    (c) => c.type === "expense" && ((!c.hidden && c.key !== "adjustment" && !isSavingsKey(c.key)) || selected.includes(c.id)),
  );

  const toggleCategory = (id: string) => {
    setError(null);
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const run = async (action: () => Promise<void>, message: string) => {
    try {
      await action();
      notify.success(message);
      onOpenChange(false);
    } catch {
      notify.error(tc("saveError"));
    }
  };

  const save = () => {
    if (scope === "categories") {
      if (selected.length === 0) return (setError("categories"), notify.invalid(t("errCategories")));
      if (selected.length > 1 && !nameBn.trim() && !nameEn.trim()) return (setError("name"), notify.invalid(t("errName")));
    }
    const limit = parseAmount(amount);
    if (!isValidAmount(limit)) return (setError("limit"), notify.invalid(t("errLimit")));
    void run(
      () =>
        saveBudget({
          month,
          limit,
          categoryIds: scope === "overall" ? null : selected,
          nameBn: scope === "overall" ? null : nameBn,
          nameEn: scope === "overall" ? null : nameEn,
          editing,
        }),
      t("saved"),
    );
  };

  const canSwitchScope = !hasOverall || initialScope === "overall";
  const allIds = expenseCategories.map((c) => c.id);
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.includes(id));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {canSwitchScope && (
        <ChipGroup
          label={t("scope")}
          options={[
            { id: "overall", label: t("overall") },
            { id: "categories", label: t("byCategories") },
          ]}
          value={scope}
          onChange={(v) => {
            setScope(v as Scope);
            setError(null);
          }}
        />
      )}

      {scope === "categories" && (
        <>
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              {selected.length > 1 ? t("nameBn") : t("nameBnOptional")}
              <Input
                value={nameBn}
                maxLength={BUDGET_NAME_MAX}
                placeholder={t("nameBnPlaceholder")}
                onChange={(e) => {
                  setNameBn(e.target.value);
                  setError(null);
                }}
                aria-invalid={error === "name"}
                lang="bn"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              {selected.length > 1 ? t("nameEn") : t("nameEnOptional")}
              <Input
                value={nameEn}
                maxLength={BUDGET_NAME_MAX}
                placeholder={t("namePlaceholder")}
                onChange={(e) => {
                  setNameEn(e.target.value);
                  setError(null);
                }}
                aria-invalid={error === "name"}
                lang="en"
              />
            </label>
            <p className={`text-xs ${error === "name" ? "text-destructive" : "text-muted-foreground"}`}>
              {t("nameHint")}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>{t("categoriesLabel")}</span>
              <button
                type="button"
                className="min-h-8 px-1 text-xs font-medium text-primary"
                onClick={() => {
                  setError(null);
                  setSelected(allSelected ? [] : allIds);
                }}
              >
                {allSelected ? t("clearAll") : t("selectAll")}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t("categoriesLabel")}>
              {expenseCategories.map((c) => {
                const on = selected.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleCategory(c.id)}
                    className={`flex min-h-11 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-sm transition-colors ${
                      on ? "border-primary bg-primary/10 font-medium" : "border-border"
                    }`}
                  >
                    <CategoryIcon name={c.icon} color={c.color} small />
                    <span className="min-w-0 flex-1 truncate">{categoryName(c, locale)}</span>
                    {on && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        {t("limit")}
        <Input
          inputMode="decimal"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setError(null);
          }}
          aria-invalid={error === "limit"}
          className="tabular-nums"
        />
      </label>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error === "categories" ? t("errCategories") : error === "name" ? t("errName") : t("errLimit")}
        </p>
      )}

      <Button className="min-h-11 text-base" onClick={save}>
        {tc("save")}
      </Button>

      {editing && (
        <ConfirmDelete
          title={t("removeTitle")}
          confirmLabel={t("remove")}
          trigger={
            <Button variant="destructive" className="min-h-11">
              {t("remove")}
            </Button>
          }
          onConfirm={() => run(() => removeBudget(month, editing), t("removed"))}
        />
      )}
    </div>
  );
}
