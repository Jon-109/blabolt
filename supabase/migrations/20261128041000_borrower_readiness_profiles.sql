begin;

create table if not exists public.borrower_readiness_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  first_name text,
  business_name text,
  loan_purpose text,
  loan_amount numeric(14,2) check (loan_amount is null or loan_amount >= 0),
  monthly_net_income numeric(14,2),
  current_monthly_debt_service numeric(14,2) check (current_monthly_debt_service is null or current_monthly_debt_service >= 0),
  credit_score integer check (credit_score is null or (credit_score >= 300 and credit_score <= 850)),
  credit_score_known boolean not null default true,
  years_in_business numeric(6,2) check (years_in_business is null or years_in_business >= 0),
  sba_interest text check (sba_interest is null or sba_interest in ('yes', 'no', 'not_sure')),
  estimated_monthly_payment numeric(14,2) check (estimated_monthly_payment is null or estimated_monthly_payment >= 0),
  total_monthly_debt_service numeric(14,2) check (total_monthly_debt_service is null or total_monthly_debt_service >= 0),
  dscr numeric(10,4),
  validated_dscr numeric(10,4),
  readiness_score integer not null default 0 check (readiness_score >= 0 and readiness_score <= 100),
  readiness_band text not null default 'incomplete' check (readiness_band in ('incomplete', 'not_ready', 'needs_work', 'borderline', 'ready', 'strong_ready')),
  recommended_action text not null default 'validate_cash_flow' check (recommended_action in ('repair_structure', 'validate_cash_flow', 'loan_packaging', 'loan_brokering')),
  readiness_inputs jsonb not null default '{}'::jsonb,
  readiness_result jsonb not null default '{}'::jsonb,
  skipped boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_borrower_readiness_profiles_user_updated
  on public.borrower_readiness_profiles(user_id, updated_at desc);
create index if not exists idx_borrower_readiness_profiles_band
  on public.borrower_readiness_profiles(readiness_band, updated_at desc);
create index if not exists idx_borrower_readiness_profiles_recommendation
  on public.borrower_readiness_profiles(recommended_action, updated_at desc);

alter table public.borrower_readiness_profiles enable row level security;
revoke all on table public.borrower_readiness_profiles from public, anon, authenticated;

drop trigger if exists trg_set_updated_at_borrower_readiness_profiles on public.borrower_readiness_profiles;
create trigger trg_set_updated_at_borrower_readiness_profiles
before update on public.borrower_readiness_profiles
for each row execute function public.set_updated_at();

commit;
