begin;

-- Daily operational readiness snapshots. These preserve the inputs needed to
-- calibrate future readiness models against real facility outcomes without
-- treating the current heuristic as a credit decision.
create table if not exists public.partner_client_readiness_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_account_id uuid not null references public.client_accounts(id) on delete cascade,
  snapshot_date date not null default current_date,
  source text not null default 'daily_cron' check (source in ('daily_cron','workspace_view','manual')),
  score integer not null check (score between 0 and 100),
  band text not null check (band in ('not_started','early','developing','nearly_ready','ready_for_review')),
  component_scores jsonb not null default '{}'::jsonb,
  blockers jsonb not null default '[]'::jsonb,
  strengths jsonb not null default '[]'::jsonb,
  missing_evidence_count integer not null default 0 check (missing_evidence_count >= 0),
  missing_evidence_urgent_count integer not null default 0 check (missing_evidence_urgent_count >= 0),
  consistency_issue_count integer not null default 0 check (consistency_issue_count >= 0),
  consistency_urgent_count integer not null default 0 check (consistency_urgent_count >= 0),
  created_at timestamptz not null default now(),
  unique (organization_id, client_account_id, snapshot_date, source)
);

create index if not exists idx_partner_readiness_snapshots_client
on public.partner_client_readiness_snapshots(client_account_id, snapshot_date desc);

create index if not exists idx_partner_readiness_snapshots_org
on public.partner_client_readiness_snapshots(organization_id, snapshot_date desc);

alter table public.partner_client_readiness_snapshots enable row level security;

drop policy if exists partner_readiness_snapshots_read_org_members on public.partner_client_readiness_snapshots;
create policy partner_readiness_snapshots_read_org_members on public.partner_client_readiness_snapshots
for select using (public.is_org_member(organization_id, auth.uid()));

commit;
