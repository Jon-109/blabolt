begin;

-- Partner document requests: collaborative document collection between an
-- organization member and a borrower client. Mutations are performed through
-- server-side service-role routes after explicit permission checks.
create table if not exists public.partner_document_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_account_id uuid not null references public.client_accounts(id) on delete cascade,
  loan_request_id uuid references public.loan_requests(id) on delete set null,
  requirement_key text,
  title text not null,
  description text,
  due_date date,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'submitted', 'approved', 'rejected', 'cancelled')),
  requested_by uuid not null references auth.users(id) on delete restrict,
  submitted_at timestamptz,
  submission_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_partner_document_requests_org on public.partner_document_requests(organization_id, created_at desc);
create index if not exists idx_partner_document_requests_client on public.partner_document_requests(client_account_id, status);
create index if not exists idx_partner_document_requests_status on public.partner_document_requests(organization_id, status);
create index if not exists idx_partner_document_requests_due_date on public.partner_document_requests(due_date) where status in ('open', 'in_progress', 'submitted');

alter table public.partner_document_requests enable row level security;

drop trigger if exists trg_set_updated_at_partner_document_requests on public.partner_document_requests;
create trigger trg_set_updated_at_partner_document_requests
before update on public.partner_document_requests
for each row execute function public.set_updated_at();

-- Notes and lifecycle events provide the lightweight audit trail for the
-- document workflow without exposing auth-user joins to the browser.
create table if not exists public.partner_document_request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.partner_document_requests(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_role text not null default 'system' check (actor_role in ('partner', 'borrower', 'system')),
  event_type text not null check (event_type in ('created', 'status_changed', 'note', 'reviewed')),
  body text,
  created_at timestamptz not null default now()
);

create index if not exists idx_partner_document_request_events_request on public.partner_document_request_events(request_id, created_at);
create index if not exists idx_partner_document_request_events_org on public.partner_document_request_events(organization_id, created_at desc);

alter table public.partner_document_request_events enable row level security;

create or replace function public.is_document_request_borrower(request_client_account_id uuid, uid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.client_accounts
    where id = request_client_account_id and user_id = uid
  );
$$;

-- Defense-in-depth reads for browsers; all writes still go through server routes.
drop policy if exists partner_document_requests_read_org_members on public.partner_document_requests;
create policy partner_document_requests_read_org_members on public.partner_document_requests
for select using (public.is_org_member(organization_id, auth.uid()));

drop policy if exists partner_document_requests_read_borrower on public.partner_document_requests;
create policy partner_document_requests_read_borrower on public.partner_document_requests
for select using (public.is_document_request_borrower(client_account_id, auth.uid()));

drop policy if exists partner_document_request_events_read_org_members on public.partner_document_request_events;
create policy partner_document_request_events_read_org_members on public.partner_document_request_events
for select using (public.is_org_member(organization_id, auth.uid()));

drop policy if exists partner_document_request_events_read_borrower on public.partner_document_request_events;
create policy partner_document_request_events_read_borrower on public.partner_document_request_events
for select using (
  exists (
    select 1 from public.partner_document_requests request
    where request.id = request_id
      and public.is_document_request_borrower(request.client_account_id, auth.uid())
  )
);

-- Organization member invitations. Only hashes of single-use invitation tokens
-- are stored; plaintext tokens exist only in the invitation email/response.
create table if not exists public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  role text not null default 'member' check (role in ('admin', 'member')),
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by uuid not null references auth.users(id) on delete restrict,
  accepted_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_organization_invitations_org on public.organization_invitations(organization_id, status);
create index if not exists idx_organization_invitations_email on public.organization_invitations(lower(email));
create index if not exists idx_organization_invitations_expires on public.organization_invitations(expires_at) where status = 'pending';

drop index if exists public.organization_invitations_one_pending_per_org_email;
create unique index organization_invitations_one_pending_per_org_email
on public.organization_invitations(organization_id, lower(email))
where status = 'pending';

alter table public.organization_invitations enable row level security;

drop trigger if exists trg_set_updated_at_organization_invitations on public.organization_invitations;
create trigger trg_set_updated_at_organization_invitations
before update on public.organization_invitations
for each row execute function public.set_updated_at();

drop policy if exists organization_invitations_read_org_admins on public.organization_invitations;
create policy organization_invitations_read_org_admins on public.organization_invitations
for select using (public.is_org_admin(organization_id, auth.uid()));

-- Subscription billing state mirrored from Stripe webhooks. Stripe remains the
-- source of truth; these columns make portal rendering and entitlement checks cheap.
alter table public.organizations
  add column if not exists subscription_status text,
  add column if not exists stripe_price_id text,
  add column if not exists current_period_end timestamptz,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists billing_email text;

create index if not exists idx_organizations_subscription_status on public.organizations(subscription_status);

comment on column public.organizations.subscription_status is 'Stripe subscription status such as trialing, active, past_due, or canceled';
comment on column public.organizations.current_period_end is 'End of the current Stripe subscription period, mirrored by webhook';

grant execute on function public.is_document_request_borrower(uuid, uuid) to authenticated;

commit;
