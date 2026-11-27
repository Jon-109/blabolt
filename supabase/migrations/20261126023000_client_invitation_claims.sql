begin;

-- Explicit borrower claim workflow for partner-managed client accounts.
alter table public.client_accounts
  add column if not exists claimed_at timestamptz;

-- Accounts already linked before this workflow was introduced are treated as claimed.
update public.client_accounts
set claimed_at = coalesce(claimed_at, now())
where user_id is not null;

create table if not exists public.client_invitations (
  id uuid primary key default gen_random_uuid(),
  client_account_id uuid not null references public.client_accounts(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_invitations_email_lowercase check (email = lower(email))
);

create unique index if not exists idx_client_invitations_one_pending_per_client
  on public.client_invitations(client_account_id)
  where status = 'pending';
create index if not exists idx_client_invitations_org_status on public.client_invitations(organization_id,status,created_at desc);
create index if not exists idx_client_invitations_token_hash on public.client_invitations(token_hash);

alter table public.client_invitations enable row level security;

drop trigger if exists trg_set_updated_at_client_invitations on public.client_invitations;
create trigger trg_set_updated_at_client_invitations
before update on public.client_invitations
for each row execute function public.set_updated_at();

-- Partner organization members can inspect invitation state as defense-in-depth.
-- All writes continue through server-side service-role routes with explicit checks.
drop policy if exists client_invitations_read_org_members on public.client_invitations;
create policy client_invitations_read_org_members on public.client_invitations
for select using (public.is_org_member(organization_id, auth.uid()));

commit;
