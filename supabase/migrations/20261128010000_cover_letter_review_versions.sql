begin;

-- Immutable lender cover-letter snapshots plus a lightweight partner review workflow.
-- Content versions are append-only; only review metadata changes state after submission.
create table if not exists public.cover_letter_versions (
  id uuid primary key default gen_random_uuid(),
  loan_request_id uuid not null references public.loan_requests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  content text not null,
  inputs jsonb not null default '{}'::jsonb,
  generation_spec_version text,
  source text not null default 'manual_edit' check (source in ('ai', 'fallback', 'manual_edit', 'partner_edit', 'backfill')),
  review_status text not null default 'draft' check (review_status in ('draft', 'in_review', 'changes_requested', 'approved')),
  submitted_at timestamptz,
  submitted_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (loan_request_id, version_number)
);

create index if not exists idx_cover_letter_versions_request on public.cover_letter_versions(loan_request_id, version_number desc);
create index if not exists idx_cover_letter_versions_user on public.cover_letter_versions(user_id, created_at desc);
create index if not exists idx_cover_letter_versions_review on public.cover_letter_versions(review_status, submitted_at desc) where review_status in ('in_review', 'changes_requested');

alter table public.cover_letter_versions enable row level security;

-- Application writes are performed through server routes using the service role so state
-- transitions cannot be forged by direct table writes. Owners and their partner organization
-- members may read the resulting audit trail.
drop policy if exists cover_letter_versions_read_owner_or_partner on public.cover_letter_versions;
create policy cover_letter_versions_read_owner_or_partner on public.cover_letter_versions
for select using (
  auth.uid() = user_id
  or exists (
    select 1
    from public.client_accounts ca
    where ca.user_id = cover_letter_versions.user_id
      and ca.organization_id is not null
      and public.is_org_member(ca.organization_id, auth.uid())
  )
);

-- Partners can optionally require review before a borrower cover letter becomes package-ready.
alter table public.partner_client_workspace_settings
  add column if not exists cover_letter_review_required boolean not null default false;

-- Expand the legacy request-level status so the borrower checklist can distinguish
-- partner-review workflow states while preserving existing approved/generated semantics.
alter table public.loan_requests drop constraint if exists loan_requests_cover_letter_status_check;
alter table public.loan_requests
  add constraint loan_requests_cover_letter_status_check
  check (cover_letter_status in ('not_started', 'draft', 'generated', 'in_review', 'changes_requested', 'approved'));

-- Keep the optional review requirement enforceable even if a borrower uses a direct
-- authenticated PostgREST write rather than the application route. Service-role partner
-- approval is not blocked because auth.uid() is null in that context.
create or replace function public.enforce_partner_loan_packaging_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cover_letter_write boolean;
  cover_letter_approval_write boolean;
begin
  if auth.uid() is not null and auth.uid() = new.user_id and exists (
    select 1
    from public.client_accounts ca
    join public.partner_client_workspace_settings ws
      on ws.client_account_id = ca.id
     and ws.organization_id = ca.organization_id
    where ca.user_id = new.user_id
      and ca.organization_id is not null
      and ws.loan_packaging_enabled = false
    limit 1
  ) then
    raise exception 'Loan packaging is not enabled for the borrower workspace by the partner.';
  end if;

  if tg_op = 'INSERT' then
    cover_letter_write := new.cover_letter_content is not null
      or new.cover_letter_status is distinct from 'not_started'
      or new.cover_letter_inputs is distinct from '{}'::jsonb;
    cover_letter_approval_write := new.cover_letter_status = 'approved';
  else
    cover_letter_write := new.cover_letter_content is distinct from old.cover_letter_content
      or new.cover_letter_inputs is distinct from old.cover_letter_inputs
      or new.cover_letter_status is distinct from old.cover_letter_status;
    cover_letter_approval_write := new.cover_letter_status = 'approved'
      and old.cover_letter_status is distinct from 'approved';
  end if;

  if auth.uid() is not null and auth.uid() = new.user_id and cover_letter_write and exists (
    select 1
    from public.client_accounts ca
    join public.partner_client_workspace_settings ws
      on ws.client_account_id = ca.id
     and ws.organization_id = ca.organization_id
    where ca.user_id = new.user_id
      and ca.organization_id is not null
      and ws.cover_letter_enabled = false
    limit 1
  ) then
    raise exception 'Cover letter generation is not enabled for the borrower workspace by the partner.';
  end if;

  if auth.uid() is not null and auth.uid() = new.user_id and cover_letter_approval_write and exists (
    select 1
    from public.client_accounts ca
    join public.partner_client_workspace_settings ws
      on ws.client_account_id = ca.id
     and ws.organization_id = ca.organization_id
    where ca.user_id = new.user_id
      and ca.organization_id is not null
      and ws.cover_letter_review_required = true
    limit 1
  ) then
    raise exception 'Cover letter approval requires partner review for this workspace.';
  end if;
  return new;
end;
$$;

-- Version rows may transition through review metadata, but the artifact being reviewed
-- cannot be rewritten in place. Corrections are represented as new versions.
create or replace function public.enforce_cover_letter_version_immutability()
returns trigger
language plpgsql
as $$
begin
  if new.id is distinct from old.id
    or new.loan_request_id is distinct from old.loan_request_id
    or new.user_id is distinct from old.user_id
    or new.version_number is distinct from old.version_number
    or new.content is distinct from old.content
    or new.inputs is distinct from old.inputs
    or new.generation_spec_version is distinct from old.generation_spec_version
    or new.source is distinct from old.source
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Cover-letter version content is immutable; create a new version instead.';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_cover_letter_version_immutability on public.cover_letter_versions;
create trigger enforce_cover_letter_version_immutability
before update on public.cover_letter_versions
for each row execute function public.enforce_cover_letter_version_immutability();

-- Preserve one historical snapshot for cover letters created before versioning existed.
insert into public.cover_letter_versions (
  loan_request_id,
  user_id,
  version_number,
  content,
  inputs,
  generation_spec_version,
  source,
  review_status,
  reviewed_at,
  reviewed_by,
  created_by,
  created_at
)
select
  lr.id,
  lr.user_id,
  1,
  lr.cover_letter_content,
  coalesce(lr.cover_letter_inputs, '{}'::jsonb),
  nullif(lr.cover_letter_inputs ->> 'generationSpecVersion', ''),
  'backfill',
  case when lr.cover_letter_status = 'approved' then 'approved' else 'draft' end,
  case when lr.cover_letter_status = 'approved' then coalesce(lr.updated_at, now()) else null end,
  case when lr.cover_letter_status = 'approved' then lr.user_id else null end,
  lr.user_id,
  coalesce(lr.updated_at, now())
from public.loan_requests lr
where nullif(btrim(coalesce(lr.cover_letter_content, '')), '') is not null
on conflict (loan_request_id, version_number) do nothing;

commit;
