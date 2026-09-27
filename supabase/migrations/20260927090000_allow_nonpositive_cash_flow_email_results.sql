begin;

alter table public.financing_leads
  drop constraint if exists financing_leads_monthly_net_income_check;

alter table public.financing_leads
  add constraint financing_leads_monthly_net_income_check
  check (monthly_net_income >= -10000000 and monthly_net_income <= 10000000);

commit;
