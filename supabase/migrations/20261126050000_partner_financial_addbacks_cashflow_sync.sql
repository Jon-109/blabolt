begin;

alter table public.partner_client_financial_periods
  add column if not exists other_income numeric(14,2),
  add column if not exists interest_income numeric(14,2),
  add column if not exists non_recurring_income numeric(14,2),
  add column if not exists non_recurring_expenses numeric(14,2),
  add column if not exists taxes numeric(14,2);

commit;
