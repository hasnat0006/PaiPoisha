// Roadmap step 5 (spec §5 Done when): setting a budget, adding entries and changing the month start day update the bars.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/shell/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { db } from "@/db/db";
import { insertRow } from "@/db/repo";
import { ensureSeeded } from "@/db/seed";
import type { Transaction } from "@/db/types";
import { setMonthStartDay } from "@/features/settings/settingsActions";
import { I18nProvider } from "@/i18n/provider";
import BudgetsPage from "./page";

const ids: Record<string, string> = {};
const spend = (amount_paisa: number, occurred_at: string) =>
  insertRow<Transaction>("transactions", {
    type: "expense", amount_paisa, wallet_id: ids.cash, to_wallet_id: null, category_id: ids.groceries,
    fee_paisa: 0, note: "", occurred_at,
  });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-20T12:00:00+06:00"));
  localStorage.setItem("mm.language", "en");
  window.history.replaceState({}, "", "/budgets/");
  await db.delete();
  await db.open();
  await ensureSeeded("Cash");
  ids.cash = (await db.wallets.toArray())[0].id;
  ids.groceries = (await db.categories.toArray()).find((c) => c.key === "groceries")!.id;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("budgets", () => {
  it("updates the bar when a budget is set, entries are added and the start day changes", async () => {
    render(<I18nProvider><AppShell><BudgetsPage /></AppShell><Toaster /></I18nProvider>);
    await screen.findByText("No budgets for this month yet");

    // set: Groceries ৳1,000
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    fireEvent.click(await screen.findByRole("button", { name: "Selected categories" }));
    fireEvent.click(await screen.findByRole("button", { name: "Groceries" }));
    fireEvent.change(screen.getByLabelText("Monthly limit"), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("৳1,000 left");

    // add entries: ৳800 on 10 Nov → amber, 11 days to go (20 Nov → 30 Nov)
    await act(() => spend(80000, "2026-11-10T10:00:00+06:00"));
    await screen.findByText("৳200 left · 11 days to go");

    // ৳300 more → over
    await act(() => spend(30000, "2026-11-18T10:00:00+06:00"));
    await screen.findByText("৳100 over");

    // start day 15: the period becomes 15 Nov → 14 Dec, so the 10 Nov entry drops out
    await act(() => setMonthStartDay(15, "en"));
    await screen.findByText("৳700 left");
  });

  it("carries last month's budget into this month", async () => {
    await insertRow("budgets", { category_id: null, category_ids: null, name: null, name_en: null, name_bn: null, group_id: null, month: "2026-10", limit_paisa: 500000 }); // overall ৳5,000 in October
    render(<I18nProvider><AppShell><BudgetsPage /></AppShell></I18nProvider>);
    await screen.findByText("Overall");
    await waitFor(() => expect(screen.getByText("৳5,000 left")).toBeTruthy());
  });

  it("tracks a multi-category budget and shows where it was spent", async () => {
    const transportId = (await db.categories.toArray()).find((c) => c.key === "transport")!.id;
    await act(() => spend(60000, "2026-11-12T10:00:00+06:00")); // Groceries ৳600
    await act(() =>
      insertRow<Transaction>("transactions", {
        type: "expense",
        amount_paisa: 25000,
        wallet_id: ids.cash,
        to_wallet_id: null,
        category_id: transportId,
        fee_paisa: 0,
        note: "Rickshaw",
        occurred_at: "2026-11-15T10:00:00+06:00",
      }),
    ); // Transport ৳250

    render(<I18nProvider><AppShell><BudgetsPage /></AppShell><Toaster /></I18nProvider>);
    await screen.findByText("No budgets for this month yet");

    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    fireEvent.click(await screen.findByRole("button", { name: "Selected categories" }));
    fireEvent.click(screen.getByRole("button", { name: "Groceries" }));
    fireEvent.click(screen.getByRole("button", { name: "Transport" }));
    fireEvent.change(screen.getByLabelText("Bangla name"), { target: { value: "মাসের খরচ" } });
    fireEvent.change(screen.getByLabelText("English name"), { target: { value: "Monthly Expenses" } });
    fireEvent.change(screen.getByLabelText("Monthly limit"), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("Monthly Expenses");
    await screen.findByText("৳150 left · 11 days to go");

    // Tap the budget bar to inspect where it was spent
    fireEvent.click(screen.getByRole("button", { name: /Monthly Expenses/i }));
    await screen.findByText("Where it was spent");
    expect(screen.getByText("৳600")).toBeTruthy();
    expect(screen.getByText("৳250")).toBeTruthy();
  });

  it("lets an existing pre-migration Overall budget be edited into selected categories", async () => {
    await insertRow("budgets", { category_id: null, category_ids: null, name: null, name_en: null, name_bn: null, group_id: null, month: "2026-11", limit_paisa: 500000 });
    render(<I18nProvider><AppShell><BudgetsPage /></AppShell><Toaster /></I18nProvider>);
    fireEvent.click(await screen.findByRole("button", { name: /Overall/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.click(await screen.findByRole("button", { name: "Selected categories" }));
    fireEvent.click(screen.getByRole("button", { name: "Groceries" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Groceries");
  });

  it("shows all matching transactions when opening a budget, not just the first 10", async () => {
    await insertRow("budgets", { category_id: ids.groceries, category_ids: [ids.groceries], name: null, name_en: null, name_bn: null, group_id: "g-groceries", month: "2026-11", limit_paisa: 500000 });
    for (let i = 1; i <= 12; i++) {
      const day = String(i).padStart(2, "0");
      await insertRow<Transaction>("transactions", {
        type: "expense",
        amount_paisa: 10000,
        wallet_id: ids.cash,
        to_wallet_id: null,
        category_id: ids.groceries,
        fee_paisa: 0,
        note: `Grocery item ${i}`,
        occurred_at: `2026-11-${day}T10:00:00+06:00`,
      });
    }

    render(<I18nProvider><AppShell><BudgetsPage /></AppShell><Toaster /></I18nProvider>);
    fireEvent.click(await screen.findByRole("button", { name: /Groceries/i }));
    await screen.findByText("Where it was spent");

    for (let i = 1; i <= 12; i++) {
      expect(screen.getByText(new RegExp(`Grocery item ${i}\\b`))).toBeTruthy();
    }
  });
});
