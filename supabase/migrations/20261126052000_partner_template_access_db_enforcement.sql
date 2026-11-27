begin;

create or replace function public.enforce_partner_legacy_template_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.client_accounts ca
    join public.partner_client_workspace_settings ws
      on ws.client_account_id = ca.id
     and ws.organization_id = ca.organization_id
    where ca.user_id = new.user_id
      and ca.organization_id is not null
    group by ca.user_id
    having not bool_or(new.template_type::text = any(ws.enabled_template_types))
  ) then
    raise exception 'This template is not enabled for the borrower workspace by the partner.';
  end if;
  return new;
end;
$$;

create or replace function public.enforce_partner_guided_template_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.client_accounts ca
    join public.partner_client_workspace_settings ws
      on ws.client_account_id = ca.id
     and ws.organization_id = ca.organization_id
    where ca.user_id = new.user_id
      and ca.organization_id is not null
    group by ca.user_id
    having not bool_or(new.template_key::text = any(ws.enabled_template_types))
  ) then
    raise exception 'This template is not enabled for the borrower workspace by the partner.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_partner_legacy_template_access on public.template_submissions;
create trigger trg_partner_legacy_template_access
before insert or update on public.template_submissions
for each row execute function public.enforce_partner_legacy_template_access();

drop trigger if exists trg_partner_guided_template_access on public.guided_template_submissions;
create trigger trg_partner_guided_template_access
before insert or update on public.guided_template_submissions
for each row execute function public.enforce_partner_guided_template_access();

commit;
