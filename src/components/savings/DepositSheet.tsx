// Add or edit a DPS or FDR plan.
"use client";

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
import { addMonthsIsoDate, bpsToInput, parseBps } from "@/lib/deposits";
import { paisaToInput } from "@/lib/entries";
import { isValidAmount, parseAmount } from "@/lib/money";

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
        <DrawerHeader className="text-left">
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
  const initialStart = editing?.start_date ?? todayIso();
  const initialTenure = editing ? String(editing.tenure_months) : "12";

  const [kind, setKind] = useState<DepositKind>(editing?.kind ?? "dps");
  const [name, setName] = useState(editing?.name ?? "");
  const [institution, setInstitution] = useState(editing?.institution ?? "");
  const [amount, setAmount] = useState(editing ? paisaToInput(editing.kind === "fdr" ? editing.principal_paisa : editing.installment_paisa) : "");
  const [rate, setRate] = useState(editing ? bpsToInput(editing.interest_bps) : "");
  const [tenure, setTenure] = useState(initialTenure);
  const [startDate, setStartDate] = useState(initialStart);
  const [maturityDate, setMaturityDate] = useState(editing?.maturity_date ?? addMonthsIsoDate(initialStart, Number(initialTenure)));
  const [depositDay, setDepositDay] = useState(editing?.deposit_day ? String(editing.deposit_day) : "10");
  const [paid, setPaid] = useState(editing ? String(editing.installments_paid) : "0");
  const [maturityOverride, setMaturityOverride] = useState(editing?.maturity_amount_paisa ? paisaToInput(editing.maturity_amount_paisa) : "");
  const [status, setStatus] = useState<DepositStatus>(editing?.status ?? "active");
  const [walletId, setWalletId] = useState<string>(editing?.wallet_id ?? "");
  const [deduct, setDeduct] = useState(false);
  const [color, setColor] = useState(editing?.color ?? "#0284c7");
  const [icon, setIcon] = useState(editing?.icon ?? "landmark");
  const [note, setNote] = useState(editing?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  const updateTenureOrStart = (nextStart: string, nextTenure: string) => {
    setStartDate(nextStart);
    setTenure(nextTenure);
    const months = Number(nextTenure);
    if (!editing && Number.isInteger(months) && months >= 1 && months <= 600) {
      setMaturityDate(addMonthsIsoDate(nextStart, months));
    }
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
    const fail = (key: string) => (setError(key), notify.invalid(t(key)));
    if (!name.trim()) return fail("errName");
    const amt = parseAmount(amount);
    if (!isValidAmount(amt)) return fail("errAmount");
    const bps = parseBps(rate);
    if (bps === null) return fail("errRate");
    const months = Number(tenure);
    if (!Number.isInteger(months) || months < 1 || months > 600) return fail("errTenure");
    const paidCount = kind === "dps" ? Number(paid || "0") : 0;
    if (kind === "dps" && (!Number.isInteger(paidCount) || paidCount < 0 || paidCount > months)) return fail("errPaid");
    const dDay = kind === "dps" && depositDay.trim() ? Number(depositDay) : null;
    if (dDay !== null && (!Number.isInteger(dDay) || dDay < 1 || dDay > 28)) return fail("errDepositDay");
    let matOverride: number | null = null;
    if (maturityOverride.trim()) {
      const parsed = parseAmount(maturityOverride);
      if (!isValidAmount(parsed)) return fail("errAmount");
      matOverride = parsed;
    }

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
            tenure_months: months,
            start_date: startDate,
            maturity_date: maturityDate,
            deposit_day: dDay,
            installments_paid: paidCount,
            maturity_amount_paisa: matOverride,
            status,
            wallet_id: walletId || null,
            color,
            icon,
            note,
          },
          data,
          { editingId: editing?.id, deductFromWallet: !editing && deduct && Boolean(walletId) },
        ),
      editing ? t("updated") : t("added"),
    );
  };

  const walletOptions = [
    { id: "", label: t("noWallet") },
    ...data.activeWallets.map((w) => ({ id: w.id, label: w.name })),
  ];

  return (
    <div className="flex flex-col gap-3 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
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

      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        {t("institution")}
        <Input
          value={institution}
          maxLength={DEPOSIT_NAME_MAX}
          placeholder={t("institutionPlaceholder")}
          onChange={(e) => setInstitution(e.target.value)}
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          {kind === "fdr" ? t("principal") : t("installment")}
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            aria-invalid={error === "errAmount"}
            className="tabular-nums"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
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
            className="tabular-nums"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          {t("tenure")}
          <Input
            inputMode="numeric"
            value={tenure}
            onChange={(e) => updateTenureOrStart(startDate, e.target.value)}
            aria-invalid={error === "errTenure"}
            className="tabular-nums"
          />
        </label>
        {kind === "dps" ? (
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            {t("installmentsPaid")}
            <Input
              inputMode="numeric"
              value={paid}
              onChange={(e) => {
                setPaid(e.target.value);
                setError(null);
              }}
              aria-invalid={error === "errPaid"}
              className="tabular-nums"
            />
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            {t("maturityOverride")}
            <Input
              inputMode="decimal"
              value={maturityOverride}
              placeholder={t("optional")}
              onChange={(e) => setMaturityOverride(e.target.value)}
              className="tabular-nums"
            />
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          {t("startDate")}
          <Input type="date" value={startDate} onChange={(e) => updateTenureOrStart(e.target.value, tenure)} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          {t("maturityDate")}
          <Input type="date" value={maturityDate} onChange={(e) => setMaturityDate(e.target.value)} />
        </label>
      </div>

      {kind === "dps" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            {t("depositDay")}
            <Input
              inputMode="numeric"
              value={depositDay}
              onChange={(e) => {
                setDepositDay(e.target.value);
                setError(null);
              }}
              aria-invalid={error === "errDepositDay"}
              className="tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            {t("maturityOverride")}
            <Input
              inputMode="decimal"
              value={maturityOverride}
              placeholder={t("optional")}
              onChange={(e) => setMaturityOverride(e.target.value)}
              className="tabular-nums"
            />
          </label>
        </div>
      )}

      <FieldSelect label={t("sourceWallet")} placeholder={t("noWallet")} options={walletOptions} value={walletId} onChange={setWalletId} />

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
