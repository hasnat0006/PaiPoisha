import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/db";
import { ensureSeeded } from "@/db/seed";
import type { EntriesData } from "@/features/entries/useEntries";
import { walletBalances } from "@/lib/balances";
import { deleteDeposit, payDpsInstallment, saveDeposit } from "./depositActions";

async function loadData(): Promise<EntriesData> {
  const [entries, wallets, categories, budgets, deposits] = await Promise.all([
    db.transactions.toArray(),
    db.wallets.toArray(),
    db.categories.toArray(),
    db.budgets.toArray(),
    db.deposits.toArray(),
  ]);
  return {
    entries: entries.filter((x) => !x.deleted_at),
    wallets: wallets.filter((x) => !x.deleted_at),
    activeWallets: wallets.filter((x) => !x.deleted_at && !x.archived),
    categories: categories.filter((x) => !x.deleted_at),
    budgets: budgets.filter((x) => !x.deleted_at),
    deposits: deposits.filter((x) => !x.deleted_at),
    settings: null,
    startDay: 1,
  };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeeded("Cash");
});

describe("depositActions", () => {
  it("saves an FDR and optionally deducts from the source wallet", async () => {
    const data = await loadData();
    const cash = data.activeWallets[0];
    await db.wallets.update(cash.id, { opening_balance_paisa: 5_000_000 }); // ৳50,000

    await saveDeposit(
      {
        kind: "fdr",
        name: "1-year FDR",
        institution: "BRAC Bank",
        principal_paisa: 2_000_000, // ৳20,000
        installment_paisa: 0,
        interest_bps: 850,
        tenure_months: 12,
        start_date: "2026-11-01",
        maturity_date: "2027-11-01",
        deposit_day: null,
        installments_paid: 0,
        maturity_amount_paisa: null,
        status: "active",
        wallet_id: cash.id,
        color: "#0284c7",
        icon: "landmark",
        note: "",
      },
      data,
      { deductFromWallet: true },
    );

    const after = await loadData();
    expect(after.deposits).toHaveLength(1);
    expect(after.entries).toHaveLength(1);
    expect(walletBalances(after.wallets, after.entries).get(cash.id)).toBe(3_000_000); // ৳30,000 left
  });

  it("pays a DPS installment and deducts from wallet when requested", async () => {
    const data = await loadData();
    const cash = data.activeWallets[0];
    await db.wallets.update(cash.id, { opening_balance_paisa: 1_000_000 }); // ৳10,000

    await saveDeposit(
      {
        kind: "dps",
        name: "Monthly DPS",
        institution: "bKash",
        principal_paisa: 0,
        installment_paisa: 200_000, // ৳2,000
        interest_bps: 800,
        tenure_months: 24,
        start_date: "2026-11-01",
        maturity_date: "2028-11-01",
        deposit_day: 10,
        installments_paid: 0,
        maturity_amount_paisa: null,
        status: "active",
        wallet_id: cash.id,
        color: "#e2136e",
        icon: "landmark",
        note: "",
      },
      data,
    );

    const mid = await loadData();
    const dps = mid.deposits![0];
    await payDpsInstallment(dps, mid, { walletId: cash.id, deductFromWallet: true });

    const after = await loadData();
    expect(after.deposits![0].installments_paid).toBe(1);
    expect(walletBalances(after.wallets, after.entries).get(cash.id)).toBe(800_000); // ৳8,000 left

    await deleteDeposit(dps.id);
    expect((await loadData()).deposits).toHaveLength(0);
  });
});
