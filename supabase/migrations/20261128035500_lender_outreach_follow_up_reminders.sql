begin;

alter table public.lender_outreach_activities
  add column if not exists follow_up_reminder_sent_at timestamptz;

commit;
