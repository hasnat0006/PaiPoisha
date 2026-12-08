-- 0011_multi_budgets_and_deposits:
-- 1. Multi-category budgets: add category_ids, name, group_id to public.budgets.
-- 2. DPS & FDR tracking: add public.deposits with RLS, updated_at trigger, and row limits.

alter table public.budgets
  add column if not exists category_ids uuid[],
  add column if not exists name text,
  add column if not exists group_id uuid;

alter table public.budgets
  add constraint budgets_name_len check (name is null or char_length(name) <= 30);

create table public.deposits (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('dps', 'fdr')),
  name text not null check (char_length(name) between 1 and 30),
  institution text not null default '' check (char_length(institution) <= 30),
  principal_paisa bigint not null default 0 check (principal_paisa >= 0 and principal_paisa <= 9999999999900),
  installment_paisa bigint not null default 0 check (installment_paisa >= 0 and installment_paisa <= 9999999999900),
  interest_bps integer not null default 0 check (interest_bps >= 0 and interest_bps <= 100000),
  tenure_months integer not null check (tenure_months between 1 and 600),
  start_date text not null check (char_length(start_date) <= 40),
  maturity_date text not null check (char_length(maturity_date) <= 40),
  deposit_day smallint check (deposit_day is null or deposit_day between 1 and 28),
  installments_paid integer not null default 0 check (installments_paid >= 0 and installments_paid <= 600),
  maturity_amount_paisa bigint check (maturity_amount_paisa is null or (maturity_amount_paisa >= 0 and maturity_amount_paisa <= 9999999999900)),
  status text not null default 'active' check (status in ('active', 'matured', 'closed')),
  wallet_id uuid references public.wallets(id),
  color text not null check (char_length(color) <= 20),
  icon text not null check (char_length(icon) <= 40),
  note text not null default '' check (char_length(note) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger deposits_updated_at before insert or update on public.deposits
  for each row execute function public.set_updated_at();
create index deposits_user_updated on public.deposits (user_id, updated_at);
alter table public.deposits enable row level security;
create policy "own rows" on public.deposits for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Update row-limit helper to give deposits an explicit 500-row cap, and attach the trigger.
create or replace function public.enforce_row_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cap integer := case tg_table_name
    when 'transactions' then 50000 when 'wallets' then 50 when 'categories' then 200
    when 'budgets' then 5000 when 'deposits' then 500 else 50 end;
  today date := (now() at time zone 'Asia/Dhaka')::date;
  r record;
  over boolean;
begin
  for r in select user_id, count(*)::integer as n from new_rows group by user_id loop
    insert into public.upload_usage (user_id, day, rows) values (r.user_id, today, r.n)
    on conflict (user_id, day) do update set rows = public.upload_usage.rows + excluded.rows;
    if (select u.rows from public.upload_usage u where u.user_id = r.user_id and u.day = today) > 5000 then
      raise exception 'daily upload limit reached' using errcode = '54000';
    end if;
    execute format('select count(*) > %s from public.%I where user_id = $1', cap, tg_table_name) into over using r.user_id;
    if over then raise exception '% limit reached (%)', tg_table_name, cap using errcode = '54000'; end if;
  end loop;
  delete from public.upload_usage where day < today - 7;
  return null;
end $$;

create trigger deposits_row_limits after insert on public.deposits referencing new table as new_rows
  for each statement execute function public.enforce_row_limits();
