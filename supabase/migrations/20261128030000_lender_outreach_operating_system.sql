begin;

create table if not exists public.loan_package_submissions (
  id uuid primary key default gen_random_uuid(),
  loan_request_id uuid not null unique references public.loan_requests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_account_id uuid references public.client_accounts(id) on delete set null,
  service_type text not null default 'loan_brokering' check (service_type in ('loan_packaging', 'loan_brokering')),
  status text not null default 'submitted' check (status in ('submitted', 'in_review', 'ready_for_outreach', 'outreach_in_progress', 'lender_interested', 'connected', 'funded', 'closed_lost')),
  package_snapshot jsonb not null default '{}'::jsonb,
  document_manifest jsonb not null default '[]'::jsonb,
  cover_letter_snapshot text,
  cover_letter_inputs jsonb not null default '{}'::jsonb,
  broker_fee_agreement jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_loan_package_submissions_status
  on public.loan_package_submissions(status, submitted_at desc);
create index if not exists idx_loan_package_submissions_client
  on public.loan_package_submissions(client_account_id, submitted_at desc);

alter table public.loan_package_submissions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'loan_package_submissions'
      and policyname = 'loan_package_submissions_admin_all'
  ) then
    create policy loan_package_submissions_admin_all
      on public.loan_package_submissions
      for all
      using (public.is_admin(auth.uid()))
      with check (public.is_admin(auth.uid()));
  end if;
end
$$;

drop trigger if exists set_loan_package_submissions_updated_at on public.loan_package_submissions;
create trigger set_loan_package_submissions_updated_at
before update on public.loan_package_submissions
for each row execute function public.set_updated_at();

create table if not exists public.lender_outreach_lenders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  lender_type text,
  website text,
  contact_name text,
  contact_email text,
  contact_phone text,
  min_loan_amount numeric(14,2),
  max_loan_amount numeric(14,2),
  loan_purposes text[] not null default '{}',
  industries text[] not null default '{}',
  geographies text[] not null default '{}',
  credit_box_notes text,
  notes text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lender_outreach_lenders_active
  on public.lender_outreach_lenders(is_active, name);

alter table public.lender_outreach_lenders enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'lender_outreach_lenders'
      and policyname = 'lender_outreach_lenders_admin_all'
  ) then
    create policy lender_outreach_lenders_admin_all
      on public.lender_outreach_lenders
      for all
      using (public.is_admin(auth.uid()))
      with check (public.is_admin(auth.uid()));
  end if;
end
$$;

drop trigger if exists set_lender_outreach_lenders_updated_at on public.lender_outreach_lenders;
create trigger set_lender_outreach_lenders_updated_at
before update on public.lender_outreach_lenders
for each row execute function public.set_updated_at();

create table if not exists public.lender_outreach_activities (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.loan_package_submissions(id) on delete cascade,
  lender_id uuid references public.lender_outreach_lenders(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  activity_type text not null check (activity_type in ('submission_created', 'stage_changed', 'note', 'lender_created', 'feeler_drafted', 'feeler_sent', 'follow_up_scheduled', 'lender_response', 'lender_interested', 'lender_declined', 'connected_to_borrower', 'funded', 'closed_lost')),
  outcome text,
  subject text,
  body text,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_lender_outreach_activities_submission
  on public.lender_outreach_activities(submission_id, occurred_at desc);
create index if not exists idx_lender_outreach_activities_lender
  on public.lender_outreach_activities(lender_id, occurred_at desc);

alter table public.lender_outreach_activities enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'lender_outreach_activities'
      and policyname = 'lender_outreach_activities_admin_all'
  ) then
    create policy lender_outreach_activities_admin_all
      on public.lender_outreach_activities
      for all
      using (public.is_admin(auth.uid()))
      with check (public.is_admin(auth.uid()));
  end if;
end
$$;

commit;
