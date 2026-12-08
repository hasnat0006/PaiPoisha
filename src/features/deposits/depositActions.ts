/**
 * DPS & FDR writes, with optional wallet deduction via `transactions`.
 */
import { db } from "@/db/db";
import { insertRow, softDelete, updateRow } from "@/db/repo";
import type { Deposit, DepositKind, DepositStatus, Transaction } from "@/db/types";
import type { EntriesData } from "@/features/entries/useEntries";
import { isValidAmount, type Paisa } from "@/lib/money";

export const DEPOSIT_NAME_MAX = 30;
export const DEPOSIT_NOTE_MAX = 100;

export interface DepositFields {
  kind: DepositKind;
  name: string;
  institution: string;
  principal_paisa: Paisa;
  installment_paisa: Paisa;
  interest_bps: number;
  tenure_months: number;
  start_date: string;
  maturity_date: string;
  deposit_day: number | null;
  installments_paid: number;
  maturity_amount_paisa: Paisa | null;
  status: DepositStatus;
  wallet_id: string | null;
  color: string;
  icon: string;
  note: string;
}

function recordWalletDeduction(walletId: string, amount_paisa: Paisa, note: string, data: EntriesData): Promise<Transaction> | null {
  if (!isValidAmount(amount_paisa)) return null;
  const cat = data.categories.find((c) => c.key === "other_expense") ?? data.categories.find((c) => c.type === "expense");
  if (!cat) return null;
  return insertRow<Transaction>("transactions", {
    type: "expense",
    amount_paisa,
    wallet_id: walletId,
    to_wallet_id: null,
    category_id: cat.id,
    fee_paisa: 0,
    note: note.slice(0, DEPOSIT_NOTE_MAX),
    occurred_at: new Date().toISOString(),
  });
}

export async function saveDeposit(
  fields: DepositFields,
  data: EntriesData,
  options?: { editingId?: string; deductFromWallet?: boolean },
): Promise<void> {
  const row: DepositFields = {
    ...fields,
    name: fields.name.trim().slice(0, DEPOSIT_NAME_MAX),
    institution: fields.institution.trim().slice(0, DEPOSIT_NAME_MAX),
    note: fields.note.trim().slice(0, DEPOSIT_NOTE_MAX),
    principal_paisa: fields.kind === "fdr" ? fields.principal_paisa : 0,
    installment_paisa: fields.kind === "dps" ? fields.installment_paisa : 0,
    deposit_day: fields.kind === "dps" ? fields.deposit_day : null,
    installments_paid: fields.kind === "dps" ? fields.installments_paid : 0,
  };

  await db.transaction("rw", db.deposits, db.transactions, async () => {
    if (options?.editingId) {
      await updateRow<Deposit>("deposits", options.editingId, row);
      return;
    }
    await insertRow<Deposit>("deposits", row);
    if (options?.deductFromWallet && row.wallet_id) {
      const initialAmount = row.kind === "fdr" ? row.principal_paisa : row.installment_paisa * row.installments_paid;
      if (initialAmount > 0) await recordWalletDeduction(row.wallet_id, initialAmount, row.name, data);
    }
  });
}

export async function payDpsInstallment(
  deposit: Deposit,
  data: EntriesData,
  options?: { walletId?: string | null; deductFromWallet?: boolean },
): Promise<void> {
  if (deposit.kind !== "dps") return;
  const nextPaid = Math.min(deposit.tenure_months, deposit.installments_paid + 1);
  await db.transaction("rw", db.deposits, db.transactions, async () => {
    await updateRow<Deposit>("deposits", deposit.id, { installments_paid: nextPaid });
    if (options?.deductFromWallet && options.walletId) {
      await recordWalletDeduction(options.walletId, deposit.installment_paisa, deposit.name, data);
    }
  });
}

export const deleteDeposit = (id: string) => softDelete("deposits", id);
