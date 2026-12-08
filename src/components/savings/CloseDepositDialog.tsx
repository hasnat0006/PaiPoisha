// Close or mature a DPS/FDR and transfer the received amount back to a wallet.
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { notify } from "@/components/common/notify";
import { ChipGroup } from "@/components/entries/ChipGroup";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Deposit } from "@/db/types";
import { closeDepositToWallet } from "@/features/deposits/depositActions";
import type { EntriesData } from "@/features/entries/useEntries";
import { depositTotalPaid, estimateMaturityPaisa } from "@/lib/deposits";
import { paisaToInput } from "@/lib/entries";
import { isValidAmount, parseAmount } from "@/lib/money";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deposit: Deposit | null;
  data: EntriesData;
  onDone?: () => void;
}

export function CloseDepositDialog({ open, onOpenChange, deposit, data, onDone }: Props) {
  const t = useTranslations("savings");
  if (!deposit) return null;
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-w-md">
        <DrawerHeader className="shrink-0 text-left">
          <DrawerTitle className="text-lg">{t("closeTitle", { name: deposit.name })}</DrawerTitle>
        </DrawerHeader>
        <CloseForm
          key={deposit.id}
          deposit={deposit}
          data={data}
          close={() => {
            onOpenChange(false);
            onDone?.();
          }}
        />
      </DrawerContent>
    </Drawer>
  );
}

function CloseForm({ deposit, data, close }: { deposit: Deposit; data: EntriesData; close: () => void }) {
  const t = useTranslations("savings");
  const tc = useTranslations("common");
  const [status, setStatus] = useState<"closed" | "matured">("closed");
  const defaultAmount = paisaToInput(
    status === "matured" ? estimateMaturityPaisa(deposit) : depositTotalPaid(deposit),
  );
  const [amount, setAmount] = useState(defaultAmount);
  const [walletId, setWalletId] = useState(deposit.wallet_id ?? data.activeWallets[0]?.id ?? "");
  const [bad, setBad] = useState(false);

  const onStatusChange = (next: string) => {
    const s = next as "closed" | "matured";
    setStatus(s);
    setAmount(paisaToInput(s === "matured" ? estimateMaturityPaisa(deposit) : depositTotalPaid(deposit)));
    setBad(false);
  };

  const confirm = async () => {
    const received = amount.trim() === "" ? 0 : parseAmount(amount);
    if (received === null || (received > 0 && !isValidAmount(received)) || received < 0) {
      setBad(true);
      notify.invalid(t("errAmount"));
      return;
    }
    if (received > 0 && !walletId) {
      notify.invalid(t("errWallet"));
      return;
    }
    try {
      await closeDepositToWallet(deposit, data, { walletId, receivedPaisa: received, status });
      notify.success(t("closedSaved"));
      close();
    } catch {
      notify.error(tc("saveError"));
    }
  };

  return (
    <div className="flex flex-col gap-3.5 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <ChipGroup
        label={t("closeAs")}
        options={[
          { id: "closed", label: t("statuses.closed") },
          { id: "matured", label: t("statuses.matured") },
        ]}
        value={status}
        onChange={onStatusChange}
      />

      <label className="flex flex-col gap-1.5 text-sm font-medium text-foreground/80">
        {t("receivedAmount")}
        <Input
          inputMode="decimal"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setBad(false);
          }}
          aria-invalid={bad}
          className="h-11 bg-background text-foreground tabular-nums placeholder:text-muted-foreground/60 dark:bg-zinc-900"
        />
      </label>

      {data.activeWallets.length > 0 && (
        <label className="flex flex-col gap-1.5 text-sm font-medium text-foreground/80">
          {t("transferToWallet")}
          <Select value={walletId} onValueChange={(v) => v && setWalletId(v)}>
            <SelectTrigger className="h-11 w-full bg-background px-3 text-base text-foreground dark:bg-zinc-900">
              <SelectValue placeholder={t("selectWallet")}>
                {data.activeWallets.find((w) => w.id === walletId)?.name ?? t("selectWallet")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {data.activeWallets.map((w) => (
                <SelectItem key={w.id} value={w.id} className="min-h-11 text-base">
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      )}

      {bad && (
        <p role="alert" className="text-sm text-destructive">
          {t("errAmount")}
        </p>
      )}

      <Button className="min-h-11 text-base" onClick={confirm}>
        {t("confirmClose")}
      </Button>
    </div>
  );
}
