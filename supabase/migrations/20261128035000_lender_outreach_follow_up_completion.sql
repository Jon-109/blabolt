begin;

alter table public.lender_outreach_activities
  add column if not exists follow_up_completed_at timestamptz;

create index if not exists idx_lender_outreach_open_follow_ups
  on public.lender_outreach_activities(submission_id, follow_up_due_at)
  where follow_up_due_at is not null and follow_up_completed_at is null;

commit;
