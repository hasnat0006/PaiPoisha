/**
 * Data model — the single source of truth for table shapes.
 * The same shapes exist in Dexie (src/db/db.ts) and Supabase
 * (supabase/migrations/*.sql). Change all three together — see the
 * `data-model` skill.
 *
 * Conventions:
 * - ids are UUIDs made on the device (`newId()` in repo.ts).
 * - Money fields end in `_paisa` and are integers.
 * - Timestamps are ISO-8601 strings in UTC.
 * - Rows are never hard-deleted: set `deleted_at` (needed for sync).
 */
import type { Paisa } from "@/lib/money";

export interface SyncFields {
  id: string;
  user_id: string | null; // null until the user signs in; filled on first sync
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Local only (never sent to Supabase): 1 = changed since last push. */
  _dirty?: 0 | 1;
}

export type Language = "bn" | "en";
export type Theme = "light" | "dark" | "system";

export interface Settings extends SyncFields {
  language: Language;
  bangla_digits: boolean;
  theme: Theme;
  month_start_day: number; // 1–28
}

export type WalletKind = "cash" | "mfs" | "bank" | "card";
export type MfsProvider = "bkash" | "nagad" | "rocket" | "upay" | "other";

export interface Wallet extends SyncFields {
  name: string;
  kind: WalletKind;
  provider: MfsProvider | null; // only for kind = "mfs"
  opening_balance_paisa: Paisa;
  color: string; // hex
  icon: string; // lucide icon name
  archived: boolean;
  sort_order: number;
}

export type CategoryType = "expense" | "income";

/** Built-in categories that can never be deleted (see spec §4). */
export type SystemCategoryKey = "other_expense" | "other_income" | "fees" | "adjustment";

export interface Category extends SyncFields {
  key: string | null; // stable key for defaults, e.g. "groceries"; null for custom
  name_en: string | null;
  name_bn: string | null;
  type: CategoryType;
  icon: string;
  color: string;
  is_default: boolean;
  is_system: boolean; // undeletable built-ins
  hidden: boolean;
  sort_order: number;
}

export type TransactionType = "expense" | "income" | "transfer";

export interface Transaction extends SyncFields {
  type: TransactionType;
  amount_paisa: Paisa; // always > 0; direction comes from `type`
  wallet_id: string; // the "from" wallet for transfers
  to_wallet_id: string | null; // transfers only
  category_id: string | null; // null for transfers
  fee_paisa: Paisa; // transfers only, else 0
  note: string; // up to 100 chars, may be ""
  occurred_at: string; // ISO date-time the money moved
}

export interface Budget extends SyncFields {
  category_id: string | null; // null = overall monthly budget (or multi-category when category_ids is set)
  category_ids: string[] | null; // non-empty for multi-category budgets; null for legacy single/overall
  name: string | null; // legacy custom name (up to 30 chars; kept for older app versions)
  name_en: string | null; // custom English name (up to 30 chars)
  name_bn: string | null; // custom Bangla name (up to 30 chars)
  group_id: string | null; // stable across months for copy-forward & deduplication
  month: string; // "YYYY-MM" (the period's start month)
  limit_paisa: Paisa;
}

export type DepositKind = "dps" | "fdr";
export type DepositStatus = "active" | "matured" | "closed";

export interface Deposit extends SyncFields {
  kind: DepositKind;
  name: string; // up to 30 chars
  institution: string; // bank or MFS name, up to 30 chars
  principal_paisa: Paisa; // lump sum for FDR; 0 for DPS
  installment_paisa: Paisa; // monthly installment for DPS; 0 for FDR
  interest_bps: number; // annual rate in basis points (e.g. 850 = 8.50%)
  tenure_months: number; // 1–600
  start_date: string; // ISO date-time or YYYY-MM-DD
  maturity_date: string; // ISO date-time or YYYY-MM-DD
  deposit_day: number | null; // 1–28 for DPS, null for FDR
  installments_paid: number; // integer >= 0 for DPS, 0 for FDR
  auto_deduct: boolean; // auto-deduct monthly installment on deposit_day
  last_deducted_month: string | null; // "YYYY-MM" of last auto-deduction
  maturity_amount_paisa: Paisa | null; // optional bank-quoted maturity override
  status: DepositStatus;
  wallet_id: string | null; // optional default source wallet
  color: string;
  icon: string;
  note: string; // up to 100 chars
}

/** Tables that sync with Supabase, in push order (parents before children). */
export const SYNCED_TABLES = ["settings", "wallets", "categories", "transactions", "budgets", "deposits"] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];
