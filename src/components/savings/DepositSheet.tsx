// Add or edit a DPS or FDR plan.
"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ConfirmDelete } from "@/components/common/ConfirmDelete";
import { LookPicker } from "@/components/common/LookPicker";
import { notify } from "@/components/common/notify";
import { SwitchKnob } from "@/components/common/SwitchKnob";
import { ChipGroup } from "@/components/entries/ChipGroup";
import { FieldSelect } from "@/components/entries/FieldSelect";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import type { Deposit, DepositKind, DepositStatus } from "@/db/types";
import { DEPOSIT_NAME_MAX, DEPOSIT_NOTE_MAX, deleteDeposit, saveDeposit } from "@/features/deposits/depositActions";
import type { EntriesData } from "@/features/entries/useEntries";
import { useLocale } from "@/i18n/provider";
import { addMonthsIsoDate, bpsToInput, parseBps } from "@/lib/deposits";
import { paisaToInput } from "@/lib/entries";
import { isValidAmount, parseAmount, toBanglaDigits } from "@/lib/money";

const DEPOSIT_COLORS = ["#16a34a", "#0284c7", "#7c3aed", "#0891b2", "#ca8a04", "#db2777"];
const DEPOSIT_ICONS = ["landmark", "piggy-bank", "banknote", "wallet", "credit-card", "receipt"];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Deposit | null;
  data: EntriesData;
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

function DepositForm({ editing, data, onOpenChange }: Props) {
  const t = useTranslations("savings");
  const tc = useTranslations("common");
  const { banglaDigits } = useLocale();
  const initialStart = editing?.start_date ?? todayIso();
  const initialTenure = editing ? String(editing.tenure_months) : "12";

  const eligibleWallets = data.activeWallets.filter(
    (w) => w.kind === "bank" || w.kind === "mfs" || w.id === editing?.wallet_id,
  );

  const [kind, setKind] = useState<DepositKind>(editing?.kind ?? "dps");
  const [name, setName] = useState(editing?.name ?? "");
  const [walletId, setWalletId] = useState<string>(editing?.wallet_id ?? eligibleWallets[0]?.id ?? "");
  const [amount, setAmount] = useState(editing ? paisaToInput(editing.kind === "fdr" ? editing.principal_paisa : editing.installment_paisa) : "");
  const [rate, setRate] = useState(editing ? bpsToInput(editing.interest_bps) : "");
  const [tenure, setTenure] = useState(initialTenure);
  const [startDate, setStartDate] = useState(initialStart);
  const [depositDay, setDepositDay] = useState(editing?.deposit_day ? String(editing.deposit_day) : "10");
  const [paid, setPaid] = useState(editing ? String(editing.installments_paid) : "0");
  const [maturityOverride, setMaturityOverride] = useState(editing?.maturity_amount_paisa ? paisaToInput(editing.maturity_amount_paisa) : "");
  const [status, setStatus] = useState<DepositStatus>(editing?.status ?? "active");
  const [deduct, setDeduct] = useState(false);
  const [color, setColor] = useState(editing?.color ?? DEPOSIT_COLORS[1]);
  const [icon, setIcon] = useState(editing?.icon ?? DEPOSIT_ICONS[0]);
  const [note, setNote] = useState(editing?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  const tenureMonths = Number(tenure);
  const computedMaturity =
    Number.isInteger(tenureMonths) && tenureMonths >= 1 && tenureMonths <= 600
      ? addMonthsIsoDate(startDate, tenureMonths)
      : startDate;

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
    const amt = parseAmount(amount);
    if (!isValidAmount(amt)) return fail("errAmount");
    const bps = parseBps(rate);
    if (bps === null) return fail("errRate");
    if (!Number.isInteger(tenureMonths) || tenureMonths < 1 || tenureMonths > 600) return fail("errTenure");
    const paidCount = kind === "dps" ? Number(paid || "0") : 0;
    if (kind === "dps" && (!Number.isInteger(paidCount) || paidCount < 0 || paidCount > tenureMonths)) return fail("errPaid");
    const dDay = kind === "dps" && depositDay.trim() ? Number(depositDay) : null;
    if (dDay !== null && (!Number.isInteger(dDay) || dDay < 1 || dDay > 28)) return fail("errDepositDay");
    let matOverride: number | null = null;
    if (maturityOverride.trim()) {
      const parsed = parseAmount(maturityOverride);
      if (!isValidAmount(parsed)) return fail("errAmount");
      matOverride = parsed;
    }

    const selectedWallet = data.wallets.find((w) => w.id === walletId);
    const institution = selectedWallet?.name ?? editing?.institution ?? "";

    void run(
      () =>
        saveDeposit(
          {
            kind,
            name,
            institution,
            principal_paisa: kind === "fdr" ? amt : 0,
            installment_paisa: kind === "dps" ? amt : 0,
            interest_bps: bps,
            tenure_months: tenureMonths,
            start_date: startDate,
            maturity_date: computedMaturity,
            deposit_day: dDay,
            installments_paid: paidCount,
            maturity_amount_paisa: matOverride,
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

  const walletOptions = eligibleWallets.map((w) => ({ id: w.id, label: w.name }));
  const num = (s: string) => (banglaDigits ? toBanglaDigits(s) : s);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {!editing && (
        <ChipGroup
          label={t("kind")}
          options={[
            { id: "dps", label: t("kinds.dps") },
            { id: "fdr", label: t("kinds.fdr") },
          ]}
          value={kind}
          onChange={(v) => {
            setKind(v as DepositKind);
            setError(null);
          }}
        />
      )}

      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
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
        />
      </label>

      {eligibleWallets.length === 0 ? (
        <div className="flex flex-col gap-2 rounded-lg border border-dashed p-3 text-sm">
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
        <div className="flex flex-col gap-1">
          <FieldSelect
            label={t("sourceWallet")}
            placeholder={t("selectWallet")}
            options={walletOptions}
            value={walletId}
            onChange={(v) => {
              setWalletId(v);
              setError(null);
            }}
            invalid={error === "errWallet"}
          />
          <Link
            href="/wallets/"
            onClick={() => onOpenChange(false)}
            className="self-end text-xs font-medium text-primary"
          >
            + {t("createWallet")}
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
          {kind === "fdr" ? t("principal") : t("installment")}
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            aria-invalid={error === "errAmount"}
            className="w-full min-w-0 tabular-nums"
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
          {t("rate")}
          <Input
            inputMode="decimal"
            value={rate}
            placeholder="8.5"
            onChange={(e) => {
              setRate(e.target.value);
              setError(null);
            }}
            aria-invalid={error === "errRate"}
            className="w-full min-w-0 tabular-nums"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
          {t("tenure")}
          <Input
            inputMode="numeric"
            value={tenure}
            onChange={(e) => {
              setTenure(e.target.value);
              setError(null);
            }}
            aria-invalid={error === "errTenure"}
            className="w-full min-w-0 tabular-nums"
          />
        </label>
        {kind === "dps" ? (
          <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
            {t("installmentsPaid")}
            <Input
              inputMode="numeric"
              value={paid}
              onChange={(e) => {
                setPaid(e.target.value);
                setError(null);
              }}
              aria-invalid={error === "errPaid"}
              className="w-full min-w-0 tabular-nums"
            />
          </label>
        ) : (
          <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
            {t("maturityOverride")}
            <Input
              inputMode="decimal"
              value={maturityOverride}
              placeholder={t("optional")}
              onChange={(e) => setMaturityOverride(e.target.value)}
              className="w-full min-w-0 tabular-nums"
            />
          </label>
        )}
      </div>

      <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
        {t("startDate")}
        <Input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="w-full min-w-0"
        />
      </label>

      <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm">
        <span className="text-muted-foreground">{t("maturityDate")}</span>
        <span className="font-medium tabular-nums">{num(computedMaturity)}</span>
      </div>

      {kind === "dps" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
            {t("depositDay")}
            <Input
              inputMode="numeric"
              value={depositDay}
              onChange={(e) => {
                setDepositDay(e.target.value);
                setError(null);
              }}
              aria-invalid={error === "errDepositDay"}
              className="w-full min-w-0 tabular-nums"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
            {t("maturityOverride")}
            <Input
              inputMode="decimal"
              value={maturityOverride}
              placeholder={t("optional")}
              onChange={(e) => setMaturityOverride(e.target.value)}
              className="w-full min-w-0 tabular-nums"
            />
          </label>
        </div>
      )}

      {!editing && walletId && (
        <button
          type="button"
          role="switch"
          aria-checked={deduct}
          onClick={() => setDeduct((v) => !v)}
          className="flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm"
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

      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        {t("note")}
        <Input value={note} maxLength={DEPOSIT_NOTE_MAX} onChange={(e) => setNote(e.target.value)} />
      </label>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      )}

      <Button className="min-h-11 text-base" onClick={save}>
        {tc("save")}
      </Button>

      {editing && (
        <ConfirmDelete
          title={t("deleteTitle", { name: editing.name })}
          confirmLabel={tc("delete")}
          trigger={
            <Button variant="destructive" className="min-h-11">
              {tc("delete")}
            </Button>
          }
          onConfirm={() => run(() => deleteDeposit(editing.id).then(() => undefined), t("deleted"))}
        />
      )}
    </div>
  );
}
