begin;

-- Banker portfolio operating system: facilities, workspace configuration,
-- assisted financial data, notifications, preferences, and AI insight state.
create table if not exists public.partner_client_loans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_account_id uuid not null references public.client_accounts(id) on delete cascade,
  facility_type text not null default 'term_loan' check (facility_type in ('term_loan','line_of_credit','sba_7a','sba_504','equipment','commercial_real_estate','business_acquisition','credit_card','other')),
  status text not null default 'active' check (status in ('proposed','application','underwriting','approved','closing','active','watch','renewed','paid_off','declined','charged_off')),
  loan_name text,
  lender_name text,
  original_amount numeric(14,2) check (original_amount is null or original_amount >= 0),
  current_balance numeric(14,2) check (current_balance is null or current_balance >= 0),
  interest_rate numeric(7,4) check (interest_rate is null or (interest_rate >= 0 and interest_rate <= 100)),
  payment_amount numeric(14,2) check (payment_amount is null or payment_amount >= 0),
  payment_frequency text not null default 'monthly' check (payment_frequency in ('weekly','biweekly','monthly','quarterly','annually','interest_only','other')),
  opened_on date,
  maturity_date date,
  closed_on date,
  collateral text,
  guarantors text,
  covenants text,
  notes text,
  external_reference text,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_partner_client_loans_client on public.partner_client_loans(client_account_id, status, maturity_date);
create index if not exists idx_partner_client_loans_org on public.partner_client_loans(organization_id, status, maturity_date);
create index if not exists idx_partner_client_loans_maturity on public.partner_client_loans(maturity_date) where status in ('active','watch','closing','approved','renewed');

alter table public.partner_client_loans enable row level security;

drop trigger if exists trg_set_updated_at_partner_client_loans on public.partner_client_loans;
create trigger trg_set_updated_at_partner_client_loans
before update on public.partner_client_loans
for each row execute function public.set_updated_at();

drop policy if exists partner_client_loans_read_org_members on public.partner_client_loans;
create policy partner_client_loans_read_org_members on public.partner_client_loans
for select using (public.is_org_member(organization_id, auth.uid()));

-- Per-client workspace configuration controlled by the partner.
create table if not exists public.partner_client_workspace_settings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_account_id uuid not null references public.client_accounts(id) on delete cascade,
  enabled_template_types text[] not null default array['balance_sheet','income_statement','personal_debt_summary','personal_financial_statement','business_debt_summary']::text[],
  cash_flow_required boolean not null default true,
  loan_packaging_enabled boolean not null default true,
  cover_letter_enabled boolean not null default true,
  borrower_can_upload boolean not null default true,
  partner_can_assist_templates boolean not null default true,
  document_requirement_overrides jsonb not null default '{}'::jsonb,
  financial_period_config jsonb not null default '{"annualYears":3,"includeYtd":true}'::jsonb,
  portal_message text,
  internal_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, client_account_id)
);

create index if not exists idx_partner_client_workspace_settings_client on public.partner_client_workspace_settings(client_account_id);

alter table public.partner_client_workspace_settings enable row level security;

drop trigger if exists trg_set_updated_at_partner_client_workspace_settings on public.partner_client_workspace_settings;
create trigger trg_set_updated_at_partner_client_workspace_settings
before update on public.partner_client_workspace_settings
for each row execute function public.set_updated_at();

drop policy if exists partner_client_workspace_settings_read_org_members on public.partner_client_workspace_settings;
create policy partner_client_workspace_settings_read_org_members on public.partner_client_workspace_settings
for select using (public.is_org_member(organization_id, auth.uid()));

-- Structured period financials entered by the banker, imported, or later extracted by AI.
create table if not exists public.partner_client_financial_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_account_id uuid not null references public.client_accounts(id) on delete cascade,
  period_kind text not null check (period_kind in ('annual','ytd')),
  period_year integer not null check (period_year between 1900 and 2200),
  period_end_date date,
  revenue numeric(14,2),
  cost_of_goods_sold numeric(14,2),
  operating_expenses numeric(14,2),
  rent_expense numeric(14,2),
  payroll_expense numeric(14,2),
  depreciation numeric(14,2),
  amortization numeric(14,2),
  interest_expense numeric(14,2),
  owner_compensation numeric(14,2),
  net_income numeric(14,2),
  annual_debt_service numeric(14,2),
  ebitda numeric(14,2),
  dscr numeric(8,3),
  source text not null default 'manual' check (source in ('manual','ai_extraction','import','borrower')),
  source_document_id uuid references public.loan_request_documents(id) on delete set null,
  confidence numeric(4,3) check (confidence is null or (confidence >= 0 and confidence <= 1)),
  data jsonb not null default '{}'::jsonb,
  notes text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_account_id, period_kind, period_year)
);

create index if not exists idx_partner_client_financial_periods_client on public.partner_client_financial_periods(client_account_id, period_kind, period_year desc);
create index if not exists idx_partner_client_financial_periods_org on public.partner_client_financial_periods(organization_id, updated_at desc);

alter table public.partner_client_financial_periods enable row level security;

drop trigger if exists trg_set_updated_at_partner_client_financial_periods on public.partner_client_financial_periods;
create trigger trg_set_updated_at_partner_client_financial_periods
before update on public.partner_client_financial_periods
for each row execute function public.set_updated_at();

drop policy if exists partner_client_financial_periods_read_org_members on public.partner_client_financial_periods;
create policy partner_client_financial_periods_read_org_members on public.partner_client_financial_periods
for select using (public.is_org_member(organization_id, auth.uid()));

-- Portfolio dashboard layout preferences are per banker, not per organization.
create table if not exists public.partner_dashboard_preferences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  visible_columns text[] not null default array['client','exposure','dscr','package','requests','maturity','status','activity']::text[],
  sort_key text not null default 'nextAction',
  sort_direction text not null default 'asc' check (sort_direction in ('asc','desc')),
  density text not null default 'comfortable' check (density in ('compact','comfortable')),
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

alter table public.partner_dashboard_preferences enable row level security;

drop trigger if exists trg_set_updated_at_partner_dashboard_preferences on public.partner_dashboard_preferences;
create trigger trg_set_updated_at_partner_dashboard_preferences
before update on public.partner_dashboard_preferences
for each row execute function public.set_updated_at();

drop policy if exists partner_dashboard_preferences_read_own on public.partner_dashboard_preferences;
create policy partner_dashboard_preferences_read_own on public.partner_dashboard_preferences
for select using (auth.uid() = user_id and public.is_org_member(organization_id, auth.uid()));

-- In-app actionable notification feed.
create table if not exists public.partner_notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_account_id uuid references public.client_accounts(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  notification_type text not null check (notification_type in ('document_submitted','request_overdue','evidence_reviewed','client_activity','loan_maturity','ai_insight','system')),
  severity text not null default 'info' check (severity in ('info','success','warning','urgent')),
  title text not null,
  body text not null default '',
  action_url text,
  entity_type text,
  entity_id uuid,
  dedupe_key text,
  metadata jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists partner_notifications_dedupe_unique
on public.partner_notifications(organization_id, dedupe_key)
where dedupe_key is not null;
create index if not exists idx_partner_notifications_org_unread on public.partner_notifications(organization_id, created_at desc) where read_at is null;
create index if not exists idx_partner_notifications_user on public.partner_notifications(user_id, created_at desc);

alter table public.partner_notifications enable row level security;

drop policy if exists partner_notifications_read_org_members on public.partner_notifications;
create policy partner_notifications_read_org_members on public.partner_notifications
for select using (public.is_org_member(organization_id, auth.uid()) and (user_id is null or user_id = auth.uid()));

create table if not exists public.partner_notification_preferences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default false,
  document_submitted boolean not null default true,
  request_overdue boolean not null default true,
  evidence_reviewed boolean not null default true,
  client_activity boolean not null default true,
  loan_maturity boolean not null default true,
  ai_insights boolean not null default true,
  weekly_digest boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

alter table public.partner_notification_preferences enable row level security;

drop trigger if exists trg_set_updated_at_partner_notification_preferences on public.partner_notification_preferences;
create trigger trg_set_updated_at_partner_notification_preferences
before update on public.partner_notification_preferences
for each row execute function public.set_updated_at();

drop policy if exists partner_notification_preferences_read_own on public.partner_notification_preferences;
create policy partner_notification_preferences_read_own on public.partner_notification_preferences
for select using (auth.uid() = user_id and public.is_org_member(organization_id, auth.uid()));

-- AI insights are stored as reviewable recommendations. They are not automatic
-- credit decisions and do not expose raw document contents to browser clients.
create table if not exists public.partner_ai_insights (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_account_id uuid references public.client_accounts(id) on delete cascade,
  insight_type text not null check (insight_type in ('missing_evidence','financial_analysis','loan_risk','document_followup','next_action','data_quality')),
  severity text not null default 'info' check (severity in ('info','positive','warning','urgent')),
  title text not null,
  body text not null,
  recommendation text,
  evidence jsonb not null default '{}'::jsonb,
  model text,
  confidence numeric(4,3) check (confidence is null or (confidence >= 0 and confidence <= 1)),
  status text not null default 'active' check (status in ('active','dismissed','resolved')),
  dedupe_key text,
  generated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists partner_ai_insights_dedupe_active
on public.partner_ai_insights(organization_id, client_account_id, dedupe_key)
where dedupe_key is not null and status = 'active';
create index if not exists idx_partner_ai_insights_org on public.partner_ai_insights(organization_id, status, created_at desc);
create index if not exists idx_partner_ai_insights_client on public.partner_ai_insights(client_account_id, status, created_at desc);

alter table public.partner_ai_insights enable row level security;

drop trigger if exists trg_set_updated_at_partner_ai_insights on public.partner_ai_insights;
create trigger trg_set_updated_at_partner_ai_insights
before update on public.partner_ai_insights
for each row execute function public.set_updated_at();

drop policy if exists partner_ai_insights_read_org_members on public.partner_ai_insights;
create policy partner_ai_insights_read_org_members on public.partner_ai_insights
for select using (public.is_org_member(organization_id, auth.uid()));

commit;
