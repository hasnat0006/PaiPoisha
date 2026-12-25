// End-to-end-ish flow for roadmap step 2: add, edit, delete + undo, offline (Dexie only).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/shell/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { db } from "@/db/db";
import { insertRow } from "@/db/repo";
import { ensureSeeded } from "@/db/seed";
import type { Transaction } from "@/db/types";
import { I18nProvider } from "@/i18n/provider";
import HomePage from "./page";

const renderPage = () =>
  render(
    <I18nProvider>
      <AppShell>
        <HomePage />
      </AppShell>
      <Toaster />
    </I18nProvider>,
  );

/** Tap the amount (the pad opens only then), then the keys. The sheet loads lazily. */
const pad = async (keys: string) => {
  fireEvent.click(await screen.findByRole("button", { name: "Amount" }));
  for (const k of keys) fireEvent.click(await screen.findByRole("button", { name: k }));
};
/** Texts of the toasts on screen (sonner renders them outside the page tree). */
const toasts = () => [...document.querySelectorAll("[data-sonner-toast]")].map((el) => el.textContent ?? "");

/** Save → the "check before saving" summary → Confirm. */
const save = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
};
/** Delete → the "are you sure?" dialog → Delete. */
const confirmDelete = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
};

const pickCategory = async (name: string) => {
  fireEvent.click(await screen.findByRole("combobox", { name: "Category" })); // also the tap that makes the pad step aside
  fireEvent.click(await screen.findByRole("option", { name }));
};

beforeEach(async () => {
  localStorage.setItem("mm.language", "en"); // English labels and ASCII digits
  await db.delete();
  await db.open();
});
afterEach(cleanup);

describe("adding and listing entries", () => {
  it("adds an expense in amount + 3 taps, edits it, deletes it and undoes the delete", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add your first expense" }));

    expect(screen.queryByRole("button", { name: "7" })).toBeNull(); // the pad opens only when the amount is tapped
    // amount → category → Save (wallet and date are pre-filled)
    await pad("150");
    await pickCategory("Groceries");
    expect(screen.queryByRole("button", { name: "7" })).toBeNull(); // the pad steps aside so wallet/date/note fit
    fireEvent.click(screen.getByRole("button", { name: "Amount" }));
    expect(screen.getByRole("button", { name: "7" })).toBeTruthy(); // tapping the amount brings it back
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // the summary shows what will be saved; Edit goes back with everything kept, and nothing is saved yet
    expect(await screen.findByText("Check before saving")).toBeTruthy();
    expect(screen.getByText("৳150")).toBeTruthy();
    expect(screen.getByText(/Expense · Groceries/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect((await screen.findByRole("button", { name: "Amount" })).textContent).toBe("৳150");
    expect(await db.transactions.count()).toBe(0);
    await save();

    const row = await screen.findByRole("button", { name: /Groceries.*Cash.*−৳150/ });
    const [tx] = await db.transactions.toArray();
    expect(tx).toMatchObject({ type: "expense", amount_paisa: 15000, _dirty: 1, deleted_at: null });

    // edit: tap the row, add a digit, save
    fireEvent.click(row);
    await pad("0");
    await save();
    await screen.findByRole("button", { name: /−৳1,500/ });
    expect((await db.transactions.get(tx.id))?.amount_paisa).toBe(150000);

    // delete, then undo
    fireEvent.click(screen.getByRole("button", { name: /−৳1,500/ }));
    await confirmDelete();
    await screen.findByText("No entries yet");
    expect((await db.transactions.get(tx.id))?.deleted_at).not.toBeNull();
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Undo" })));
    await screen.findByRole("button", { name: /−৳1,500/ });
    expect((await db.transactions.get(tx.id))?.deleted_at).toBeNull();
  });

  it("keeps an unsaved entry when the sheet is closed, and starts fresh after saving it", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add your first expense" }));
    await pad("75");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }); // close without saving
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Add your first expense" }));
    expect((await screen.findByRole("button", { name: "Amount" })).textContent).toContain("75"); // still there
    await pickCategory("Groceries");
    await save();
    await screen.findByRole("button", { name: /Groceries.*−৳75/ });

    fireEvent.click(screen.getByRole("button", { name: "Add entry" }));
    expect((await screen.findByRole("button", { name: "Amount" })).textContent).toBe("৳0"); // saved: nothing kept
  });

  it("a left swipe on the page opens the next tab; a vertical one doesn't", async () => {
    window.history.pushState({}, "", "/");
    renderPage();
    const page = await screen.findByRole("button", { name: "Add your first expense" });
    const swipe = (x0: number, x1: number, y1 = 300) => {
      fireEvent.touchStart(page, { touches: [{ clientX: x0, clientY: 300 }] });
      fireEvent.touchEnd(page, { changedTouches: [{ clientX: x1, clientY: y1 }] });
    };
    swipe(300, 290, 600); // mostly down: a scroll
    expect(window.location.pathname).toBe("/");
    swipe(300, 150);
    await waitFor(() => expect(window.location.pathname).toBe("/transactions/")); // after the slide-out
    window.history.pushState({}, "", "/");
  });

  it("asks for an amount and a category before saving", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add your first expense" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Enter an amount");
    await waitFor(() => expect(toasts().join()).toContain("Enter an amount")); // inline + toast (user, 2026-11-08)
    await pad("50");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Choose a category"));
    await waitFor(() => expect(toasts().join()).toContain("Choose a category"));
    expect(toasts().filter((t) => t.includes("Enter an amount"))).toHaveLength(0); // replaced, not stacked
    expect(await db.transactions.count()).toBe(0);
  });

  it("says so when an entry can't be deleted, and keeps the sheet open", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add your first expense" }));
    await pad("150");
    await pickCategory("Groceries");
    await save();
    fireEvent.click(await screen.findByRole("button", { name: /Groceries.*−৳150/ }));

    // The next database update (the soft delete) fails, as on a phone that is out of storage.
    const failing = vi.spyOn(Object.getPrototypeOf(db.transactions), "update").mockRejectedValueOnce(new Error("disk full"));
    await confirmDelete();
    await waitFor(() => expect(toasts().join()).toContain("Couldn’t delete. Please try again"));
    expect(screen.getAllByRole("button", { name: "Delete" }).length).toBeGreaterThan(0); // still open, nothing lost
    expect((await db.transactions.toArray())[0].deleted_at).toBeNull();
    failing.mockRestore();
  });

  it("shows wallets from the start, before any entry", async () => {
    renderPage();
    expect(await screen.findByText("Total balance")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Add wallet/ }).getAttribute("href")).toMatch(/^\/wallets/);
    expect(screen.getByText("Cash")).toBeTruthy(); // the seeded wallet, before any entry
    expect(screen.queryByText("Income")).toBeNull(); // Income · Spent · Net hidden while all are ৳0
  });

  it("explains that a transfer needs a second wallet", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add your first expense" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Transfer" }));
    expect(await screen.findByText("Add a second wallet to make a transfer")).toBeTruthy();
    const save = screen.getAllByRole("button", { name: "Save" })[0];
    expect(within(save.parentElement!).getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  });

  it("opens budget details when tapping a budget alert on Home", async () => {
    await ensureSeeded("Cash");
    const cash = (await db.wallets.toArray())[0];
    const groceries = (await db.categories.toArray()).find((c) => c.key === "groceries")!;
    const month = new Date().toISOString().slice(0, 7);
    await insertRow("budgets", {
      category_id: groceries.id,
      category_ids: [groceries.id],
      name: "Home",
      name_en: "Home",
      name_bn: "বাসা",
      group_id: "g-home",
      month,
      limit_paisa: 100000,
    });
    await insertRow<Transaction>("transactions", {
      type: "expense",
      amount_paisa: 90000,
      wallet_id: cash.id,
      to_wallet_id: null,
      category_id: groceries.id,
      fee_paisa: 0,
      note: "Rent bill",
      occurred_at: new Date().toISOString(),
    });

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Home/i }));
    await screen.findByText("Where it was spent");
    expect(screen.getAllByText(/Rent bill/).length).toBeGreaterThan(0);
  });
});
