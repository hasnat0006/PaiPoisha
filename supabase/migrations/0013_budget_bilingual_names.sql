-- 0013_budget_bilingual_names: add Bangla and English custom name columns to public.budgets.
alter table public.budgets
  add column if not exists name_en text,
  add column if not exists name_bn text;

alter table public.budgets
  add constraint budgets_name_en_len check (name_en is null or char_length(name_en) <= 30),
  add constraint budgets_name_bn_len check (name_bn is null or char_length(name_bn) <= 30);
