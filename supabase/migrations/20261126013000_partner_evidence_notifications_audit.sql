begin;

alter table public.partner_document_requests
  add column if not exists evidence_document_id uuid references public.loan_request_documents(id) on delete set null,
  add column if not exists last_reminder_sent_at timestamptz,
  add column if not exists reminder_count integer not null default 0;

create index if not exists idx_partner_document_requests_evidence on public.partner_document_requests(evidence_document_id);
create index if not exists idx_partner_document_requests_reminders on public.partner_document_requests(status, due_date) where status in ('open', 'in_progress', 'rejected');

create table if not exists public.partner_audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_role text not null default 'system' check (actor_role in ('partner', 'borrower', 'system')),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  client_account_id uuid references public.client_accounts(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_partner_audit_events_org_created on public.partner_audit_events(organization_id, created_at desc);
create index if not exists idx_partner_audit_events_entity on public.partner_audit_events(entity_type, entity_id);
create index if not exists idx_partner_audit_events_client on public.partner_audit_events(client_account_id, created_at desc);

alter table public.partner_audit_events enable row level security;

drop policy if exists partner_audit_events_read_org_members on public.partner_audit_events;
create policy partner_audit_events_read_org_members on public.partner_audit_events
for select using (public.is_org_member(organization_id, auth.uid()));

commit;
