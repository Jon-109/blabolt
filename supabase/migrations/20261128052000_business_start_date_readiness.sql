begin;

alter table public.borrower_readiness_profiles
  add column if not exists business_start_date date;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'borrower_readiness_profiles_business_start_date_not_future'
  ) then
    alter table public.borrower_readiness_profiles
      add constraint borrower_readiness_profiles_business_start_date_not_future
      check (business_start_date is null or business_start_date <= date_trunc('month', current_date)::date);
  end if;
end $$;

comment on column public.borrower_readiness_profiles.business_start_date is 'First day of the month the borrower reports the business began operating.';

commit;
