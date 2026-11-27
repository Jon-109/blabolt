begin;

alter table public.partner_client_workspace_settings
  add column if not exists ai_extraction_enabled boolean not null default false;

commit;
