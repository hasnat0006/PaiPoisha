// Add or edit a DPS or FDR plan with uniform high-contrast fields, auto maturity preview, and auto-deduct.
"use client";

import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ConfirmDelete } from "@/components/common/ConfirmDelete";
import { LookPicker } from "@/components/common/LookPicker";
import { notify } from "@/components/common/notify";
import { SwitchKnob } from "@/components/common/SwitchKnob";
import { ChipGroup } from "@/components/entries/ChipGroup";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Deposit, DepositKind, DepositStatus } from "@/db/types";
import { DEPOSIT_NAME_MAX, DEPOSIT_NOTE_MAX, deleteDeposit, saveDeposit } from "@/features/deposits/depositActions";
import type { EntriesData } from "@/features/entries/useEntries";
import { useLocale, useMoney } from "@/i18n/provider";
import { addMonthsIsoDate, bpsToInput, estimateMaturityPaisa, parseBps } from "@/lib/deposits";
import { paisaToInput } from "@/lib/entries";
import { isValidAmount, parseAmount, toAsciiDigits, toBanglaDigits } from "@/lib/money";

const DEPOSIT_COLORS = ["#16a34a", "#0284c7", "#7c3aed", "#0891b2", "#ca8a04", "#db2777"];
const DEPOSIT_ICONS = ["landmark", "piggy-bank", "banknote", "wallet", "credit-card", "receipt"];

const FIELD_CLS =
  "h-11 w-full min-w-0 bg-background text-foreground placeholder:text-muted-foreground/60 dark:bg-zinc-900";
const LABEL_CLS = "flex shrink-0 min-w-0 flex-col gap-1.5 text-sm font-medium text-foreground/80";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Deposit | null;
  data: EntriesData;
  onRequestClose?: (d: Deposit) => void;
}

const todayIso = () => {
  const dhaka = new Date(Date.now() + 6 * 3_600_000);
  return dhaka.toISOString().slice(0, 10);
};

export function DepositSheet(props: Props) {
  const t = useTranslations("savings");
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent className="mx-auto max-w-md data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-1rem)]">
        <DrawerHeader className="shrink-0 text-left">
          <DrawerTitle className="text-lg">{props.editing ? t("editTitle") : t("addTitle")}</DrawerTitle>
        </DrawerHeader>
        <DepositForm key={props.editing?.id ?? "new"} {...props} />
      </DrawerContent>
    </Drawer>
  );
}

function DepositForm({ editing, data, onOpenChange, onRequestClose }: Props) {
  const t = useTranslations("savings");
  const tc = useTranslations("common");
  const format = useFormatter();
  const { locale, banglaDigits } = useLocale();
  const { formatMoney } = useMoney();
  const num = (s: string) => (banglaDigits ? toBanglaDigits(s) : s);
  const formatDate = (iso: string) =>
    format.dateTime(new Date(`${iso}T12:00:00+06:00`), { day: "numeric", month: "short", year: "numeric" });

  const initialStart = editing?.start_date ?? todayIso();
  const initialTenure = num(editing ? String(editing.tenure_months) : "12");

  const eligibleWallets = data.activeWallets.filter(
    (w) => w.kind === "bank" || w.kind === "mfs" || w.id === editing?.wallet_id,
  );

  const [kind, setKind] = useState<DepositKind>(editing?.kind ?? "dps");
  const [name, setName] = useState(editing?.name ?? "");
  const [walletId, setWalletId] = useState<string>(editing?.wallet_id ?? eligibleWallets[0]?.id ?? "");
  const [amount, setAmount] = useState(
    editing ? num(paisaToInput(editing.kind === "fdr" ? editing.principal_paisa : editing.installment_paisa)) : "",
  );
  const [rate, setRate] = useState(editing ? num(bpsToInput(editing.interest_bps)) : "");
  const [tenure, setTenure] = useState(initialTenure);
  const [startDate, setStartDate] = useState(initialStart);
  const [depositDay, setDepositDay] = useState(num(editing?.deposit_day ? String(editing.deposit_day) : "10"));
  const [paid, setPaid] = useState(num(editing ? String(editing.installments_paid) : "0"));
  const [autoDeduct, setAutoDeduct] = useState(editing?.auto_deduct ?? false);
  const [status, setStatus] = useState<DepositStatus>(editing?.status ?? "active");
  const [deduct, setDeduct] = useState(false);
  const [color, setColor] = useState(editing?.color ?? DEPOSIT_COLORS[1]);
  const [icon, setIcon] = useState(editing?.icon ?? DEPOSIT_ICONS[0]);
  const [note, setNote] = useState(editing?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  const tenureMonths = Number(toAsciiDigits(tenure));
  const validTenure = Number.isInteger(tenureMonths) && tenureMonths >= 1 && tenureMonths <= 600;
  const computedMaturity = validTenure ? addMonthsIsoDate(startDate, tenureMonths) : startDate;

  const parsedAmt = parseAmount(amount);
  const parsedBps = parseBps(rate);
  const previewMaturityPaisa =
    isValidAmount(parsedAmt) && parsedBps !== null && validTenure
      ? estimateMaturityPaisa({
          kind,
          principal_paisa: kind === "fdr" ? parsedAmt : 0,
          installment_paisa: kind === "dps" ? parsedAmt : 0,
          interest_bps: parsedBps,
          tenure_months: tenureMonths,
          maturity_amount_paisa: null,
        })
      : null;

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
    const fail = (key: string) => (setError(key), notify.invalid(t(key)));
    if (!name.trim()) return fail("errName");
    if (!walletId) return fail("errWallet");
    if (!isValidAmount(parsedAmt)) return fail("errAmount");
    if (parsedBps === null) return fail("errRate");
    if (!validTenure) return fail("errTenure");
    const paidCount = kind === "dps" ? Number(toAsciiDigits(paid) || "0") : 0;
    if (kind === "dps" && (!Number.isInteger(paidCount) || paidCount < 0 || paidCount > tenureMonths)) return fail("errPaid");
    const dDayRaw = toAsciiDigits(depositDay).trim();
    const dDay = kind === "dps" && dDayRaw ? Number(dDayRaw) : null;
    if (dDay !== null && (!Number.isInteger(dDay) || dDay < 1 || dDay > 28)) return fail("errDepositDay");

    const selectedWallet = data.wallets.find((w) => w.id === walletId);
    const institution = selectedWallet?.name ?? editing?.institution ?? "";

    void run(
      () =>
        saveDeposit(
          {
            kind,
            name,
            institution,
            principal_paisa: kind === "fdr" ? parsedAmt : 0,
            installment_paisa: kind === "dps" ? parsedAmt : 0,
            interest_bps: parsedBps,
            tenure_months: tenureMonths,
            start_date: startDate,
            maturity_date: computedMaturity,
            deposit_day: dDay,
            installments_paid: paidCount,
            auto_deduct: kind === "dps" ? autoDeduct : false,
            last_deducted_month: editing?.last_deducted_month ?? null,
            maturity_amount_paisa: null,
            status,
            wallet_id: walletId,
            color,
            icon,
            note,
          },
          data,
          { editingId: editing?.id, deductFromWallet: !editing && deduct },
        ),
      editing ? t("updated") : t("added"),
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {!editing && (
        <div role="group" aria-label={t("kind")} className="grid shrink-0 grid-cols-2 gap-2">
          {(["dps", "fdr"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                setError(null);
              }}
              className="min-h-11 rounded-lg border text-sm font-semibold transition-colors aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {t(`kinds.${k}`)}
            </button>
          ))}
        </div>
      )}

      <label className={LABEL_CLS}>
        {t("name")}
        <Input
          value={name}
          maxLength={DEPOSIT_NAME_MAX}
          placeholder={kind === "dps" ? t("namePlaceholderDps") : t("namePlaceholderFdr")}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          aria-invalid={error === "errName"}
          className={FIELD_CLS}
        />
      </label>

      {eligibleWallets.length === 0 ? (
        <div className="flex shrink-0 flex-col gap-2 rounded-lg border border-dashed p-3 text-sm">
          <p className="text-muted-foreground">{t("noBankWallet")}</p>
          <Link
            href="/wallets/"
            onClick={() => onOpenChange(false)}
            className="inline-flex min-h-10 items-center font-medium text-primary"
          >
            {t("createWallet")}
          </Link>
        </div>
      ) : (
        <div className="flex shrink-0 flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-foreground/80">{t("sourceWallet")}</span>
            <Link href="/wallets/" onClick={() => onOpenChange(false)} className="text-xs font-medium text-primary">
              + {t("createWallet")}
            </Link>
          </div>
          <Select
            value={walletId}
            onValueChange={(v) => {
              if (v) {
                setWalletId(v);
                setError(null);
              }
            }}
          >
            <SelectTrigger
              aria-label={t("sourceWallet")}
              aria-invalid={error === "errWallet"}
              className="h-11 w-full bg-background px-3 text-base text-foreground dark:bg-zinc-900"
            >
              <SelectValue placeholder={t("selectWallet")}>
                {eligibleWallets.find((w) => w.id === walletId)?.name ?? t("selectWallet")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {eligibleWallets.map((w) => (
                <SelectItem key={w.id} value={w.id} className="min-h-11 text-base">
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="grid shrink-0 grid-cols-2 gap-3">
        <label className={LABEL_CLS}>
          {kind === "fdr" ? t("principal") : t("installment")}
          <Input
            inputMode="decimal"
            value={amount}
            placeholder={num(kind === "fdr" ? "100000" : "5000")}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            aria-invalid={error === "errAmount"}
            className={`${FIELD_CLS} tabular-nums`}
          />
        </label>
        <label className={LABEL_CLS}>
          {t("rate")}
          <Input
            inputMode="decimal"
            value={rate}
            placeholder={num("8.5")}
            onChange={(e) => {
              setRate(e.target.value);
              setError(null);
            }}
            aria-invalid={error === "errRate"}
            className={`${FIELD_CLS} tabular-nums`}
          />
        </label>
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-3">
        <label className={LABEL_CLS}>
          {t("tenure")}
          <Input
            inputMode="numeric"
            value={tenure}
            placeholder={num("12")}
            onChange={(e) => {
              setTenure(e.target.value);
              setError(null);
            }}
            aria-invalid={error === "errTenure"}
            className={`${FIELD_CLS} tabular-nums`}
          />
        </label>
        <div className={LABEL_CLS}>
          <span>{t("startDate")}</span>
          <label className="relative flex h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-base font-normal text-foreground dark:bg-zinc-900">
            <span className="truncate">{formatDate(startDate)}</span>
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              type="date"
              lang={locale}
              value={startDate}
              onChange={(e) => e.target.value && setStartDate(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              aria-label={t("startDate")}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>

      {kind === "dps" && (
        <div className="grid shrink-0 grid-cols-2 gap-3">
          <label className={LABEL_CLS}>
            {t("depositDay")}
            <Input
              inputMode="numeric"
              value={depositDay}
              placeholder={num("10")}
              onChange={(e) => {
                setDepositDay(e.target.value);
                setError(null);
              }}
              aria-invalid={error === "errDepositDay"}
              className={`${FIELD_CLS} tabular-nums`}
            />
          </label>
          <label className={LABEL_CLS}>
            {t("installmentsPaid")}
            <Input
              inputMode="numeric"
              value={paid}
              placeholder={num("0")}
              onChange={(e) => {
                setPaid(e.target.value);
                setError(null);
              }}
              aria-invalid={error === "errPaid"}
              className={`${FIELD_CLS} tabular-nums`}
            />
          </label>
        </div>
      )}

      <div className="flex shrink-0 items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm">
        <div>
          <div className="text-xs text-muted-foreground">{t("maturityDate")}</div>
          <div className="font-medium tabular-nums">{formatDate(computedMaturity)}</div>
        </div>
        {previewMaturityPaisa !== null && (
          <div className="text-right">
            <div className="text-xs text-muted-foreground">{t("estMaturity")}</div>
            <div className="font-semibold text-green-600 tabular-nums dark:text-green-400">
              {formatMoney(previewMaturityPaisa)}
            </div>
          </div>
        )}
      </div>

      {kind === "dps" && walletId && (
        <button
          type="button"
          role="switch"
          aria-checked={autoDeduct}
          onClick={() => setAutoDeduct((v) => !v)}
          className="flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2 text-left text-sm dark:bg-zinc-900"
        >
          <span>{t("autoDeduct")}</span>
          <SwitchKnob on={autoDeduct} />
        </button>
      )}

      {!editing && walletId && (
        <button
          type="button"
          role="switch"
          aria-checked={deduct}
          onClick={() => setDeduct((v) => !v)}
          className="flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2 text-left text-sm dark:bg-zinc-900"
        >
          <span>{t("deductInitial")}</span>
          <SwitchKnob on={deduct} />
        </button>
      )}

      {editing && (
        <ChipGroup
          label={t("statusLabel")}
          options={[
            { id: "active", label: t("statuses.active") },
            { id: "matured", label: t("statuses.matured") },
            { id: "closed", label: t("statuses.closed") },
          ]}
          value={status}
          onChange={(v) => setStatus(v as DepositStatus)}
        />
      )}

      <div className="shrink-0">
        <LookPicker
          color={color}
          icon={icon}
          colors={DEPOSIT_COLORS}
          icons={DEPOSIT_ICONS}
          onChange={(c) => {
            if (c.color) setColor(c.color);
            if (c.icon) setIcon(c.icon);
          }}
        />
      </div>

      <label className={LABEL_CLS}>
        {t("note")}
        <Input value={note} maxLength={DEPOSIT_NOTE_MAX} onChange={(e) => setNote(e.target.value)} className={FIELD_CLS} />
      </label>

      {error && (
        <p role="alert" className="shrink-0 text-sm text-destructive">
          {t(error)}
        </p>
      )}

      <Button className="min-h-11 shrink-0 text-base" onClick={save}>
        {tc("save")}
      </Button>

      {editing && editing.status === "active" && onRequestClose && (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0 text-base"
          onClick={() => {
            onOpenChange(false);
            onRequestClose(editing);
          }}
        >
          {t("closeAndTransfer")}
        </Button>
      )}

      {editing && (
        <ConfirmDelete
          title={t("deleteTitle", { name: editing.name })}
          confirmLabel={tc("delete")}
          trigger={
            <Button variant="destructive" className="min-h-11 shrink-0">
              {tc("delete")}
            </Button>
          }
          onConfirm={() => run(() => deleteDeposit(editing.id).then(() => undefined), t("deleted"))}
        />
      )}
    </div>
  );
}
