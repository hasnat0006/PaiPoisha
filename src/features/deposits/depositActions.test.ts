import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/db";
import { ensureSeeded } from "@/db/seed";
import type { EntriesData } from "@/features/entries/useEntries";
import { walletBalances } from "@/lib/balances";
import { closeDepositToWallet, deleteDeposit, payDpsInstallment, processDueDpsInstallments, saveDeposit } from "./depositActions";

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
  it("saves an FDR, deducts from wallet, and closes/transfers back to wallet", async () => {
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
        auto_deduct: false,
        last_deducted_month: null,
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

    const mid = await loadData();
    expect(mid.deposits).toHaveLength(1);
    expect(walletBalances(mid.wallets, mid.entries).get(cash.id)).toBe(3_000_000); // ৳30,000 left
    const fdrExpCat = mid.categories.find((c) => c.key === "fdr");
    expect(fdrExpCat).toBeDefined();
    expect(mid.entries[0].category_id).toBe(fdrExpCat!.id);

    await closeDepositToWallet(mid.deposits![0], mid, {
      walletId: cash.id,
      receivedPaisa: 2_100_000, // ৳21,000 returned
      status: "closed",
    });

    const after = await loadData();
    expect(after.deposits![0].status).toBe("closed");
    expect(walletBalances(after.wallets, after.entries).get(cash.id)).toBe(5_100_000);
    const fdrIncCat = after.categories.find((c) => c.key === "fdr_return");
    expect(fdrIncCat).toBeDefined();
    expect(after.entries.find((e) => e.type === "income")?.category_id).toBe(fdrIncCat!.id);
  });

  it("pays a DPS installment and auto-deducts on deposit_day idempotently", async () => {
    const data = await loadData();
    const cash = data.activeWallets[0];
    await db.wallets.update(cash.id, { opening_balance_paisa: 1_000_000 }); // ৳10,000

    await saveDeposit(
      {
        kind: "dps",
        name: "Monthly DPS",
        institution: "BRAC Bank",
        principal_paisa: 0,
        installment_paisa: 200_000, // ৳2,000
        interest_bps: 800,
        tenure_months: 24,
        start_date: "2026-11-01",
        maturity_date: "2028-11-01",
        deposit_day: 10,
        installments_paid: 0,
        auto_deduct: true,
        last_deducted_month: null,
        maturity_amount_paisa: null,
        status: "active",
        wallet_id: cash.id,
        color: "#0284c7",
        icon: "landmark",
        note: "",
      },
      data,
    );

    // Before deposit_day (day 9): should not auto-deduct
    expect(await processDueDpsInstallments(new Date("2026-11-09T12:00:00+06:00"))).toBe(0);

    // On deposit_day (day 10): auto-deducts once, idempotent on second call
    expect(await processDueDpsInstallments(new Date("2026-11-10T12:00:00+06:00"))).toBe(1);
    expect(await processDueDpsInstallments(new Date("2026-11-12T12:00:00+06:00"))).toBe(0);

    const mid = await loadData();
    const dps = mid.deposits![0];
    expect(dps.installments_paid).toBe(1);
    expect(dps.last_deducted_month).toBe("2026-11");
    expect(walletBalances(mid.wallets, mid.entries).get(cash.id)).toBe(800_000);
    const dpsCat = mid.categories.find((c) => c.key === "dps");
    expect(dpsCat).toBeDefined();
    expect(mid.entries[0].category_id).toBe(dpsCat!.id);

    // Manual installment payment
    await payDpsInstallment(dps, mid, { walletId: cash.id, deductFromWallet: true });
    const after = await loadData();
    expect(after.deposits![0].installments_paid).toBe(2);
    expect(walletBalances(after.wallets, after.entries).get(cash.id)).toBe(600_000);

    await deleteDeposit(dps.id);
    expect((await loadData()).deposits).toHaveLength(0);
  });
});
