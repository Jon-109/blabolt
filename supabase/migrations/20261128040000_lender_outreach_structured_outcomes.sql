begin;

alter table public.lender_outreach_activities
  add column if not exists lender_outcome text,
  add column if not exists follow_up_completion_note text;

alter table public.lender_outreach_activities
  drop constraint if exists lender_outreach_activities_lender_outcome_check;

alter table public.lender_outreach_activities
  add constraint lender_outreach_activities_lender_outcome_check
  check (
    lender_outcome is null
    or lender_outcome in ('no_response', 'requested_more_info', 'interested', 'term_sheet_received', 'declined', 'funded')
  );

create index if not exists idx_lender_outreach_activities_outcome
  on public.lender_outreach_activities(submission_id, lender_id, lender_outcome)
  where lender_outcome is not null;

commit;
