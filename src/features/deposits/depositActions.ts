/**
 * DPS & FDR writes, optional/auto wallet deductions, and close/encash to wallet.
 */
import { db } from "@/db/db";
import { insertRow, softDelete, updateRow } from "@/db/repo";
import type { Category, Deposit, DepositKind, DepositStatus, Transaction } from "@/db/types";
import type { EntriesData } from "@/features/entries/useEntries";
import { isValidAmount, type Paisa } from "@/lib/money";

export const DEPOSIT_NAME_MAX = 30;
export const DEPOSIT_NOTE_MAX = 100;

const DEPOSIT_CATEGORY_META: Record<DepositKind, { en: string; bn: string; icon: string; color: string }> = {
  dps: { en: "DPS", bn: "ডিপিএস", icon: "landmark", color: "#0284c7" },
  fdr: { en: "FDR", bn: "এফডিআর", icon: "piggy-bank", color: "#16a34a" },
};

/** Ensure a dedicated DPS or FDR category exists for `txType`, creating it if missing. */
async function ensureDepositCategory(kind: DepositKind, txType: "expense" | "income"): Promise<Category> {
  const key = txType === "expense" ? kind : `${kind}_return`;
  const all = await db.categories.toArray();
  const existing = all.find((c) => !c.deleted_at && c.key === key);
  if (existing) return existing;
  const meta = DEPOSIT_CATEGORY_META[kind];
  const sort_order = Math.max(-1, ...all.map((c) => c.sort_order)) + 1;
  return insertRow<Category>("categories", {
    key,
    name_en: meta.en,
    name_bn: meta.bn,
    type: txType,
    icon: meta.icon,
    color: meta.color,
    is_default: false,
    is_system: false,
    hidden: false,
    sort_order,
  });
}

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
  auto_deduct: boolean;
  last_deducted_month: string | null;
  maturity_amount_paisa: Paisa | null;
  status: DepositStatus;
  wallet_id: string | null;
  color: string;
  icon: string;
  note: string;
}

async function recordWalletTx(
  type: "expense" | "income",
  kind: DepositKind,
  walletId: string,
  amount_paisa: Paisa,
  note: string,
  occurredAt = new Date().toISOString(),
): Promise<Transaction | null> {
  if (!isValidAmount(amount_paisa)) return null;
  const cat = await ensureDepositCategory(kind, type);
  return insertRow<Transaction>("transactions", {
    type,
    amount_paisa,
    wallet_id: walletId,
    to_wallet_id: null,
    category_id: cat.id,
    fee_paisa: 0,
    note: note.slice(0, DEPOSIT_NOTE_MAX),
    occurred_at: occurredAt,
  });
}

export async function saveDeposit(
  fields: DepositFields,
  _data: EntriesData,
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
    auto_deduct: fields.kind === "dps" ? fields.auto_deduct : false,
  };

  await db.transaction("rw", db.deposits, db.transactions, db.categories, async () => {
    await ensureDepositCategory(row.kind, "expense");
    if (options?.editingId) {
      await updateRow<Deposit>("deposits", options.editingId, row);
      return;
    }
    await insertRow<Deposit>("deposits", row);
    if (options?.deductFromWallet && row.wallet_id) {
      const initialAmount = row.kind === "fdr" ? row.principal_paisa : row.installment_paisa * row.installments_paid;
      if (initialAmount > 0) await recordWalletTx("expense", row.kind, row.wallet_id, initialAmount, row.name);
    }
  });
}

export async function payDpsInstallment(
  deposit: Deposit,
  _data: EntriesData,
  options?: { walletId?: string | null; deductFromWallet?: boolean },
): Promise<void> {
  if (deposit.kind !== "dps") return;
  const nextPaid = Math.min(deposit.tenure_months, deposit.installments_paid + 1);
  await db.transaction("rw", db.deposits, db.transactions, db.categories, async () => {
    await updateRow<Deposit>("deposits", deposit.id, { installments_paid: nextPaid });
    if (options?.deductFromWallet && options.walletId) {
      await recordWalletTx("expense", "dps", options.walletId, deposit.installment_paisa, deposit.name);
    }
  });
}

/**
 * Close or mature a DPS/FDR and transfer the received/encashed amount back into a wallet as income.
 */
export async function closeDepositToWallet(
  deposit: Deposit,
  _data: EntriesData,
  options: { walletId: string; receivedPaisa: Paisa; status: "closed" | "matured" },
): Promise<void> {
  await db.transaction("rw", db.deposits, db.transactions, db.categories, async () => {
    await updateRow<Deposit>("deposits", deposit.id, { status: options.status, auto_deduct: false });
    if (options.receivedPaisa > 0 && options.walletId) {
      await recordWalletTx("income", deposit.kind, options.walletId, options.receivedPaisa, deposit.name);
    }
  });
}

/**
 * Process due monthly DPS auto-deductions for today (Dhaka UTC+6). Idempotent per deposit & month.
 */
export async function processDueDpsInstallments(now = new Date()): Promise<number> {
  const dhaka = new Date(now.getTime() + 6 * 3_600_000);
  const currentMonth = dhaka.toISOString().slice(0, 7);
  const todayDay = dhaka.getUTCDate();
  let count = 0;

  await db.transaction("rw", db.deposits, db.transactions, db.wallets, db.categories, async () => {
    const [deposits, wallets] = await Promise.all([
      db.deposits.toArray(),
      db.wallets.toArray(),
    ]);
    const liveWalletIds = new Set(wallets.filter((w) => !w.deleted_at).map((w) => w.id));

    for (const d of deposits) {
      if (
        d.deleted_at ||
        d.kind !== "dps" ||
        d.status !== "active" ||
        !d.auto_deduct ||
        !d.wallet_id ||
        !liveWalletIds.has(d.wallet_id) ||
        d.deposit_day === null ||
        todayDay < d.deposit_day ||
        d.last_deducted_month === currentMonth ||
        d.installments_paid >= d.tenure_months ||
        currentMonth < d.start_date.slice(0, 7)
      ) {
        continue;
      }
      const nextPaid = Math.min(d.tenure_months, d.installments_paid + 1);
      const occurredAt = `${currentMonth}-${String(d.deposit_day).padStart(2, "0")}T06:00:00.000Z`;
      await updateRow<Deposit>("deposits", d.id, {
        installments_paid: nextPaid,
        last_deducted_month: currentMonth,
      });
      await recordWalletTx("expense", "dps", d.wallet_id, d.installment_paisa, d.name, occurredAt);
      count++;
    }
  });

  return count;
}

export const deleteDeposit = (id: string) => softDelete("deposits", id);
