-- 0012_deposit_auto_deduct: support automatic monthly DPS deduction on deposit_day.
alter table public.deposits
  add column if not exists auto_deduct boolean not null default false,
  add column if not exists last_deducted_month text;

alter table public.deposits
  add constraint deposits_last_deducted_month_fmt check (last_deducted_month is null or last_deducted_month ~ '^\d{4}-\d{2}$');
