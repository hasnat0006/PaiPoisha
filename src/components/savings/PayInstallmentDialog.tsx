// Confirm paying one DPS installment, with optional deduction from a wallet.
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { notify } from "@/components/common/notify";
import { SwitchKnob } from "@/components/common/SwitchKnob";
import { FieldSelect } from "@/components/entries/FieldSelect";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import type { Deposit } from "@/db/types";
import { payDpsInstallment } from "@/features/deposits/depositActions";
import type { EntriesData } from "@/features/entries/useEntries";
import { useMoney } from "@/i18n/provider";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deposit: Deposit | null;
  data: EntriesData;
}

export function PayInstallmentDialog({ open, onOpenChange, deposit, data }: Props) {
  const t = useTranslations("savings");
  if (!deposit) return null;
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-w-md">
        <DrawerHeader className="text-left">
          <DrawerTitle className="text-lg">{t("payTitle", { name: deposit.name })}</DrawerTitle>
        </DrawerHeader>
        <PayForm key={deposit.id} deposit={deposit} data={data} close={() => onOpenChange(false)} />
      </DrawerContent>
    </Drawer>
  );
}

function PayForm({ deposit, data, close }: { deposit: Deposit; data: EntriesData; close: () => void }) {
  const t = useTranslations("savings");
  const tc = useTranslations("common");
  const { formatMoney } = useMoney();
  const [deduct, setDeduct] = useState(Boolean(deposit.wallet_id));
  const [walletId, setWalletId] = useState(deposit.wallet_id ?? data.activeWallets[0]?.id ?? "");

  const confirm = async () => {
    try {
      await payDpsInstallment(deposit, data, { deductFromWallet: deduct && Boolean(walletId), walletId: walletId || null });
      notify.success(t("installmentPaid"));
      close();
    } catch {
      notify.error(tc("saveError"));
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <p className="text-sm text-muted-foreground">
        {t("paySummary", { amount: formatMoney(deposit.installment_paisa) })}
      </p>
      {data.activeWallets.length > 0 && (
        <>
          <button
            type="button"
            role="switch"
            aria-checked={deduct}
            onClick={() => setDeduct((v) => !v)}
            className="flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm"
          >
            <span>{t("deductInstallment")}</span>
            <SwitchKnob on={deduct} />
          </button>
          {deduct && (
            <FieldSelect
              label={t("sourceWallet")}
              placeholder={t("sourceWallet")}
              options={data.activeWallets.map((w) => ({ id: w.id, label: w.name }))}
              value={walletId}
              onChange={setWalletId}
            />
          )}
        </>
      )}
      <Button className="min-h-11 text-base" onClick={confirm}>
        {t("confirmPay")}
      </Button>
    </div>
  );
}
