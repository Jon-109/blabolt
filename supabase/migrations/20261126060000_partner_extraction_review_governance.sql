begin;

alter table public.partner_client_financial_periods
  add column if not exists review_status text not null default 'not_required',
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_notes text,
  add column if not exists extraction_consistency jsonb not null default '{}'::jsonb;

alter table public.partner_client_financial_periods
  drop constraint if exists partner_client_financial_periods_review_status_check;

alter table public.partner_client_financial_periods
  add constraint partner_client_financial_periods_review_status_check
  check (review_status in ('not_required', 'pending_review', 'approved', 'rejected', 'needs_review'));

update public.partner_client_financial_periods
set review_status = 'pending_review'
where source = 'ai_extraction'
  and review_status = 'not_required';

commit;
