"use client";

// DPS & FDR tracking screen: summary totals, active plans with progress & installment pay, and matured/closed plans.
import dynamic from "next/dynamic";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { LoadError, LoadingRows } from "@/components/common/ScreenState";
import { CategoryIcon } from "@/components/entries/CategoryIcon";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { Deposit } from "@/db/types";
import { useEntries } from "@/features/entries/useEntries";
import { useLocale, useMoney } from "@/i18n/provider";
import { bpsToInput, daysUntilDate, depositTotalPaid, dpsProgress, estimateMaturityPaisa } from "@/lib/deposits";
import { toBanglaDigits } from "@/lib/money";

const DepositSheet = dynamic(() => import("@/components/savings/DepositSheet").then((m) => m.DepositSheet), { ssr: false });
const PayInstallmentDialog = dynamic(() => import("@/components/savings/PayInstallmentDialog").then((m) => m.PayInstallmentDialog), { ssr: false });
const CloseDepositDialog = dynamic(() => import("@/components/savings/CloseDepositDialog").then((m) => m.CloseDepositDialog), { ssr: false });

export default function SavingsPage() {
  const t = useTranslations();
  const format = useFormatter();
  const { ready, banglaDigits } = useLocale();
  const { formatMoney } = useMoney();
  const state = useEntries(ready ? t("entries.cashWallet") : null);
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const [editing, setEditing] = useState<Deposit | null>(null);
  const [paying, setPaying] = useState<Deposit | null>(null);
  const [payUsed, setPayUsed] = useState(false);
  const [closing, setClosing] = useState<Deposit | null>(null);
  const [closeUsed, setCloseUsed] = useState(false);

  const num = (v: string | number) => (banglaDigits ? toBanglaDigits(String(v)) : String(v));
  const edit = (d: Deposit | null) => {
    setEditing(d);
    setUsed(true);
    setOpen(true);
  };
  const openPay = (d: Deposit) => {
    setPaying(d);
    setPayUsed(true);
  };
  const openClose = (d: Deposit) => {
    setClosing(d);
    setCloseUsed(true);
  };

  if (state.status !== "ready") {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
        <PageHeader title={t("savings.title")} />
        {state.status === "loading" ? <LoadingRows /> : <LoadError onRetry={state.retry} />}
      </main>
    );
  }

  const deposits = state.deposits ?? [];
  const active = deposits.filter((d) => d.status === "active");
  const inactive = deposits.filter((d) => d.status !== "active");
  const totalSaved = active.reduce((s, d) => s + depositTotalPaid(d), 0);
  const totalMaturity = active.reduce((s, d) => s + estimateMaturityPaisa(d), 0);

  const renderCard = (d: Deposit) => {
    const paid = depositTotalPaid(d);
    const est = estimateMaturityPaisa(d);
    const daysLeft = daysUntilDate(d.maturity_date);
    const prog = dpsProgress(d);
    const rateLabel = d.interest_bps > 0 ? `${num(bpsToInput(d.interest_bps))}%` : null;

    return (
      <li key={d.id} className="rounded-xl border p-3">
        <button type="button" onClick={() => edit(d)} className="flex w-full items-start gap-3 text-left">
          <CategoryIcon name={d.icon} color={d.color} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2">
              <span className="truncate text-base font-medium">{d.name}</span>
              <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium uppercase">
                {t(`savings.kinds.${d.kind}`)}
              </span>
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {[
                d.institution,
                rateLabel,
                d.maturity_date
                  ? t("savings.maturesOn", {
                      date: format.dateTime(new Date(`${d.maturity_date}T12:00:00+06:00`), {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      }),
                    })
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span className="mt-2 flex items-baseline justify-between gap-2 text-sm tabular-nums">
              <span>
                <span className="font-semibold">{formatMoney(paid)}</span>
                <span className="text-muted-foreground"> · {t("savings.deposited")}</span>
              </span>
              <span className="text-muted-foreground">
                {t("savings.estMaturityShort", { amount: formatMoney(est) })}
              </span>
            </span>
            {d.kind === "dps" && (
              <>
                <Progress value={Math.round(prog.ratio * 100)} aria-label={d.name} className="my-1.5" />
                <span className="flex justify-between text-xs text-muted-foreground tabular-nums">
                  <span>{t("savings.installmentsProgress", { paid: num(prog.paid), total: num(prog.total) })}</span>
                  {daysLeft > 0 && <span>{t("savings.daysLeft", { days: num(daysLeft) })}</span>}
                </span>
              </>
            )}
          </span>
        </button>
        {d.status === "active" && d.kind === "dps" && d.installments_paid < d.tenure_months && (
          <div className="mt-2 border-t pt-2">
            <Button variant="outline" size="sm" className="min-h-11 w-full" onClick={() => openPay(d)}>
              {t("savings.payInstallment", { amount: formatMoney(d.installment_paisa) })}
            </Button>
          </div>
        )}
      </li>
    );
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <PageHeader title={t("savings.title")} />

      <section className="grid grid-cols-2 gap-2 rounded-xl border p-4">
        <div>
          <div className="text-xs text-muted-foreground">{t("savings.totalDeposited")}</div>
          <div className="mt-0.5 text-xl font-semibold tabular-nums">{formatMoney(totalSaved)}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">{t("savings.estMaturity")}</div>
          <div className="mt-0.5 text-xl font-semibold text-green-600 tabular-nums dark:text-green-400">
            {formatMoney(totalMaturity)}
          </div>
        </div>
      </section>

      {active.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">{t("savings.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">{active.map(renderCard)}</ul>
      )}

      <Button className="min-h-11 text-base" onClick={() => edit(null)}>
        {t("savings.add")}
      </Button>

      {inactive.length > 0 && (
        <section>
          <h2 className="mb-1.5 text-sm font-medium text-muted-foreground">{t("savings.inactiveTitle")}</h2>
          <ul className="flex flex-col gap-2 opacity-75">{inactive.map(renderCard)}</ul>
        </section>
      )}

      {used && <DepositSheet open={open} onOpenChange={setOpen} editing={editing} data={state} onRequestClose={openClose} />}
      {payUsed && <PayInstallmentDialog open={paying !== null} onOpenChange={(v) => !v && setPaying(null)} deposit={paying} data={state} />}
      {closeUsed && <CloseDepositDialog open={closing !== null} onOpenChange={(v) => !v && setClosing(null)} deposit={closing} data={state} />}
    </main>
  );
}
