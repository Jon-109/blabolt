begin;

-- Partner organizations: banks, credit unions, loan brokers, CPAs, advisors
-- who manage many borrower clients through the portal.
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  type text not null default 'advisor' check (type in ('bank', 'credit_union', 'loan_broker', 'cpa', 'advisor', 'sba_consultant', 'other')),
  plan text not null default 'trial' check (plan in ('trial', 'solo', 'team', 'office', 'enterprise')),
  status text not null default 'active' check (status in ('active', 'suspended', 'canceled')),
  seats integer not null default 1 check (seats >= 1 and seats <= 500),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_organizations_status on public.organizations(status);

alter table public.organizations enable row level security;

drop trigger if exists trg_set_updated_at_organizations on public.organizations;
create trigger trg_set_updated_at_organizations
before update on public.organizations
for each row execute function public.set_updated_at();

-- Organization membership with role-based access control.
create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_members_unique_user_per_org unique (organization_id, user_id)
);

create index if not exists idx_organization_members_user on public.organization_members(user_id);
create index if not exists idx_organization_members_org on public.organization_members(organization_id);

alter table public.organization_members enable row level security;

drop trigger if exists trg_set_updated_at_organization_members on public.organization_members;
create trigger trg_set_updated_at_organization_members
before update on public.organization_members
for each row execute function public.set_updated_at();

-- Helper: is the user a member of the given organization?
create or replace function public.is_org_member(org_id uuid, uid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org_id and user_id = uid
  );
$$;

-- Helper: is the user an owner/admin of the given organization?
create or replace function public.is_org_admin(org_id uuid, uid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org_id and user_id = uid and role in ('owner', 'admin')
  );
$$;

-- RLS: members can read their own organizations; writes go through service role.
drop policy if exists organizations_read_members on public.organizations;
create policy organizations_read_members on public.organizations
for select using (public.is_org_member(id, auth.uid()));

drop policy if exists organization_members_read_members on public.organization_members;
create policy organization_members_read_members on public.organization_members
for select using (public.is_org_member(organization_id, auth.uid()));

-- Clients belong to at most one partner organization.
alter table public.client_accounts
  add column if not exists organization_id uuid references public.organizations(id) on delete set null;

create index if not exists idx_client_accounts_organization on public.client_accounts(organization_id);

-- Partners can read their organization's clients through RLS as defense-in-depth
-- (primary access remains server-side via service role with explicit checks).
drop policy if exists client_accounts_read_org_members on public.client_accounts;
create policy client_accounts_read_org_members on public.client_accounts
for select using (
  organization_id is not null and public.is_org_member(organization_id, auth.uid())
);

commit;
