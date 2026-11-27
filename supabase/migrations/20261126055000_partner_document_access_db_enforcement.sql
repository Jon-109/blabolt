begin;

create or replace function public.enforce_partner_hidden_document_requirement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() = new.user_id and exists (
    select 1
    from public.client_accounts ca
    join public.partner_client_workspace_settings ws
      on ws.client_account_id = ca.id
     and ws.organization_id = ca.organization_id
    where ca.user_id = new.user_id
      and ca.organization_id is not null
      and (
        ws.borrower_can_upload = false
        or coalesce((ws.document_requirement_overrides -> new.requirement_key ->> 'hidden')::boolean, false) = true
      )
    limit 1
  ) then
    raise exception 'This document requirement is not enabled for the borrower workspace by the partner.';
  end if;
  return new;
end;
$$;

create or replace function public.enforce_partner_loan_packaging_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cover_letter_write boolean;
begin
  if auth.uid() is not null and auth.uid() = new.user_id and exists (
    select 1
    from public.client_accounts ca
    join public.partner_client_workspace_settings ws
      on ws.client_account_id = ca.id
     and ws.organization_id = ca.organization_id
    where ca.user_id = new.user_id
      and ca.organization_id is not null
      and ws.loan_packaging_enabled = false
    limit 1
  ) then
    raise exception 'Loan packaging is not enabled for the borrower workspace by the partner.';
  end if;

  if tg_op = 'INSERT' then
    cover_letter_write := new.cover_letter_content is not null
      or new.cover_letter_status is distinct from 'not_started'
      or new.cover_letter_inputs is distinct from '{}'::jsonb;
  else
    cover_letter_write := new.cover_letter_content is distinct from old.cover_letter_content
      or new.cover_letter_inputs is distinct from old.cover_letter_inputs
      or new.cover_letter_status is distinct from old.cover_letter_status;
  end if;

  if auth.uid() is not null and auth.uid() = new.user_id and cover_letter_write and exists (
    select 1
    from public.client_accounts ca
    join public.partner_client_workspace_settings ws
      on ws.client_account_id = ca.id
     and ws.organization_id = ca.organization_id
    where ca.user_id = new.user_id
      and ca.organization_id is not null
      and ws.cover_letter_enabled = false
    limit 1
  ) then
    raise exception 'Cover letter generation is not enabled for the borrower workspace by the partner.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_partner_hidden_document_requirement on public.loan_request_documents;
create trigger trg_partner_hidden_document_requirement
before insert or update on public.loan_request_documents
for each row execute function public.enforce_partner_hidden_document_requirement();

drop trigger if exists trg_partner_loan_packaging_access on public.loan_requests;
create trigger trg_partner_loan_packaging_access
before insert or update on public.loan_requests
for each row execute function public.enforce_partner_loan_packaging_access();

commit;
