begin;

-- Legacy template forms are still written directly by authenticated browser clients.
-- Keep that compatibility, but enforce the same product entitlement rules in the
-- database so a non-paying user cannot bypass the paywall by writing rows directly.
create or replace function public.has_template_entitlement(p_user_id uuid, p_template_type text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_template_type text := lower(trim(coalesce(p_template_type, '')));
  v_email text;
begin
  if p_user_id is null then
    return false;
  end if;

  if v_template_type not in (
    'balance_sheet',
    'income_statement',
    'business_debt_summary',
    'personal_financial_statement',
    'personal_debt_summary'
  ) then
    return false;
  end if;

  -- Server-side API routes use the service role after performing their own
  -- entitlement and partner-workspace checks.
  if coalesce(auth.role(), '') = 'service_role' then
    return true;
  end if;

  select lower(u.email)
    into v_email
  from auth.users u
  where u.id = p_user_id;

  v_email := coalesce(v_email, '');

  if exists (
    select 1
    from public.admin_users au
    where au.is_active
      and (
        au.user_id = p_user_id
        or (v_email <> '' and lower(coalesce(au.email, '')) = v_email)
      )
  ) then
    return true;
  end if;

  if exists (
    select 1
    from public.purchases p
    where p.user_id = p_user_id
      and p.paid is true
      and (
        lower(trim(coalesce(p.product_type, ''))) in ('loan_packaging', 'loan_brokering', 'templates_bundle')
        or lower(trim(coalesce(p.product_type, ''))) = v_template_type
      )
  ) then
    return true;
  end if;

  if exists (
    select 1
    from public.broker_fee_agreements bfa
    where bfa.user_id = p_user_id
      and bfa.status = 'signed'
  ) then
    return true;
  end if;

  if exists (
    select 1
    from public.client_accounts ca
    where (
      ca.user_id = p_user_id
      or (v_email <> '' and lower(coalesce(ca.email, '')) = v_email)
    )
      and (
        ca.access_packaging is true
        or ca.access_templates is true
        or lower(trim(coalesce(ca.service_level, ''))) in ('templates', 'packaging', 'brokering')
        or v_template_type = any(coalesce(ca.granted_template_types, array[]::text[]))
      )
  ) then
    return true;
  end if;

  return false;
end;
$$;

revoke all on function public.has_template_entitlement(uuid, text) from public;
revoke all on function public.has_template_entitlement(uuid, text) from anon;
revoke all on function public.has_template_entitlement(uuid, text) from authenticated;

create or replace function public.enforce_template_submission_entitlement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is null then
    raise exception 'Template submissions must belong to a user' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id then
    raise exception 'Template submission ownership cannot be changed' using errcode = '42501';
  end if;

  if not public.has_template_entitlement(new.user_id, new.template_type) then
    raise exception 'Access to this template requires an active template, packaging, or brokering entitlement' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_template_submission_entitlement() from public;
revoke all on function public.enforce_template_submission_entitlement() from anon;
revoke all on function public.enforce_template_submission_entitlement() from authenticated;

drop trigger if exists trg_template_submission_entitlement on public.template_submissions;
create trigger trg_template_submission_entitlement
before insert or update on public.template_submissions
for each row execute function public.enforce_template_submission_entitlement();

-- Packaging workflow records are written exclusively by server API routes. They
-- should not be directly writable by authenticated browser sessions because those
-- records control package completion, lender access links, generated reports, and
-- other paid workflow state.
alter table public.guided_template_submissions enable row level security;
drop policy if exists guided_template_submissions_insert_own on public.guided_template_submissions;
drop policy if exists guided_template_submissions_update_own on public.guided_template_submissions;
drop policy if exists guided_template_submissions_delete_own on public.guided_template_submissions;
revoke insert, update, delete, truncate on table public.guided_template_submissions from anon, authenticated;

alter table public.loan_request_documents enable row level security;
drop policy if exists loan_request_documents_insert_own on public.loan_request_documents;
drop policy if exists loan_request_documents_update_own on public.loan_request_documents;
drop policy if exists loan_request_documents_delete_own on public.loan_request_documents;
revoke insert, update, delete, truncate on table public.loan_request_documents from anon, authenticated;

alter table public.loan_request_document_customizations enable row level security;
drop policy if exists loan_request_document_customizations_insert_own on public.loan_request_document_customizations;
drop policy if exists loan_request_document_customizations_update_own on public.loan_request_document_customizations;
drop policy if exists loan_request_document_customizations_delete_own on public.loan_request_document_customizations;
revoke insert, update, delete, truncate on table public.loan_request_document_customizations from anon, authenticated;

alter table public.lender_access_links enable row level security;
drop policy if exists lender_access_links_insert_own on public.lender_access_links;
drop policy if exists lender_access_links_update_own on public.lender_access_links;
revoke insert, update, delete, truncate on table public.lender_access_links from anon, authenticated;

alter table public.generated_reports enable row level security;
drop policy if exists generated_reports_insert_own on public.generated_reports;
revoke insert, update, delete, truncate on table public.generated_reports from anon, authenticated;

alter table public.loan_packaging_business_research_runs enable row level security;
drop policy if exists business_research_runs_insert_own on public.loan_packaging_business_research_runs;
revoke insert, update, delete, truncate on table public.loan_packaging_business_research_runs from anon, authenticated;

do $$
begin
  if to_regclass('public.loan_packaging_documents') is not null then
    execute 'drop policy if exists "Users can insert their own loan packaging documents" on public.loan_packaging_documents';
    execute 'drop policy if exists "Users can update their own loan packaging documents" on public.loan_packaging_documents';
    execute 'drop policy if exists "Users can delete their own loan packaging documents" on public.loan_packaging_documents';
    execute 'revoke insert, update, delete, truncate on table public.loan_packaging_documents from anon, authenticated';
  end if;
end
$$;

-- The document-upload and package-archive buckets were missing in production and
-- the legacy storage policies allowed any authenticated user to write objects or
-- read every packaging document object. Upload/download operations are performed
-- by server routes with the service role after entitlement, ownership, MIME,
-- size, and magic-byte validation, so browser sessions do not need direct storage
-- write access.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'loan-package-documents',
    'loan-package-documents',
    false,
    52428800,
    array[
      'application/pdf',
      'image/png',
      'image/jpeg',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  ),
  (
    'generated-packages',
    'generated-packages',
    false,
    104857600,
    array['application/zip', 'application/pdf', 'text/plain']
  )
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

update storage.buckets
set public = false
where id = 'pdfs';

drop policy if exists "Allow insert for authenticated" on storage.objects;
drop policy if exists "Allow insert for authenticated and service role" on storage.objects;
drop policy if exists "Allow insert for service role" on storage.objects;
drop policy if exists "Authenticated users can upload loan packaging documents" on storage.objects;
drop policy if exists "Authenticated users can view loan packaging documents" on storage.objects;
drop policy if exists loan_package_docs_select_own on storage.objects;
drop policy if exists loan_package_docs_insert_own on storage.objects;
drop policy if exists loan_package_docs_update_own on storage.objects;
drop policy if exists loan_package_docs_delete_own on storage.objects;
drop policy if exists generated_packages_select_own on storage.objects;
drop policy if exists generated_packages_insert_own on storage.objects;
drop policy if exists service_role_private_object_access on storage.objects;

create policy service_role_private_object_access on storage.objects
for all to service_role
using (
  bucket_id in ('pdfs', 'loan-package-documents', 'generated-packages', 'broker-submission-snapshots')
)
with check (
  bucket_id in ('pdfs', 'loan-package-documents', 'generated-packages', 'broker-submission-snapshots')
);

commit;
