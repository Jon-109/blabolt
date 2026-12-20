begin;

-- Per-request custom checklist items live in loan_request_document_customizations,
-- not the global document_requirements seed table. Uploaded document rows must
-- therefore allow both canonical requirement keys and per-request custom keys.
alter table public.loan_request_documents
  drop constraint if exists loan_request_documents_requirement_key_fkey;

create index if not exists idx_loan_request_documents_requirement_key
  on public.loan_request_documents(requirement_key);

create unique index if not exists idx_loan_request_document_customizations_unique_active_name
  on public.loan_request_document_customizations(loan_request_id, lower(btrim(display_name)))
  where is_active;

create or replace function public.validate_loan_request_document_requirement_key()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.document_requirements requirement
    where requirement.requirement_key = new.requirement_key
  ) then
    return new;
  end if;

  if exists (
    select 1
    from public.loan_request_document_customizations customization
    where customization.loan_request_id = new.loan_request_id
      and customization.requirement_key = new.requirement_key
  ) then
    return new;
  end if;

  raise exception 'Unknown document requirement key for loan request';
end;
$$;

drop trigger if exists trg_validate_loan_request_document_requirement_key on public.loan_request_documents;
create trigger trg_validate_loan_request_document_requirement_key
before insert or update of loan_request_id, requirement_key on public.loan_request_documents
for each row execute function public.validate_loan_request_document_requirement_key();

commit;
