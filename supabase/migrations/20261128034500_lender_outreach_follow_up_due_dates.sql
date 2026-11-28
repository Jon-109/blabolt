begin;

alter table public.lender_outreach_activities
  add column if not exists follow_up_due_at timestamptz;

create index if not exists idx_lender_outreach_follow_up_due
  on public.lender_outreach_activities(follow_up_due_at)
  where follow_up_due_at is not null;

commit;
