begin;

alter table public.loan_requests enable row level security;
drop policy if exists loan_requests_insert_own on public.loan_requests;
drop policy if exists loan_requests_update_own on public.loan_requests;
drop policy if exists loan_requests_delete_own on public.loan_requests;
revoke insert, update, delete, truncate on table public.loan_requests from anon, authenticated;

alter table public.broker_fee_agreements enable row level security;
drop policy if exists broker_fee_agreements_insert_own on public.broker_fee_agreements;
drop policy if exists broker_fee_agreements_update_own on public.broker_fee_agreements;
revoke insert, update, delete, truncate on table public.broker_fee_agreements from anon, authenticated;

alter table public.purchases enable row level security;
revoke insert, update, delete, truncate on table public.purchases from anon, authenticated;

do $$
begin
  if to_regclass('public.loan_packaging') is not null then
    execute 'drop policy if exists "Users can insert their own loan packaging records" on public.loan_packaging';
    execute 'drop policy if exists "Users can update their own loan packaging records" on public.loan_packaging';
    execute 'revoke insert, update, delete, truncate on table public.loan_packaging from anon, authenticated';
  end if;
end
$$;

commit;
