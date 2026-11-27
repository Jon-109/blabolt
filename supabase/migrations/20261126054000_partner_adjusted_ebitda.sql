begin;

alter table public.partner_client_financial_periods
  add column if not exists adjusted_ebitda numeric(14,2);

update public.partner_client_financial_periods
set adjusted_ebitda = ebitda
where adjusted_ebitda is null
  and ebitda is not null;

commit;
