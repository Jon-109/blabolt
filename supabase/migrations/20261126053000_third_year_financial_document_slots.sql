begin;

insert into public.document_requirements (
  requirement_key, service_type, loan_purpose, category, display_name, description,
  required, sort_order, template_key, max_size_mb, allowed_mime_types, is_active
) values
  (
    'income_statement_annual_year_3', 'loan_packaging', null, 'financial_statement',
    'Income Statement - Annual (Year 3)',
    'Full-year profit and loss statement for three years ago. Optional unless required by your lender or partner.',
    false, 53, 'income_statement', 25,
    array['application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']::text[],
    true
  ),
  (
    'business_tax_return_year_3', 'loan_packaging', null, 'tax_return',
    'Business Tax Return - Year 3',
    'Signed federal business tax return for three years ago. Optional unless required by your lender or partner.',
    false, 62, null, 50,
    array['application/pdf']::text[],
    true
  )
on conflict (requirement_key) do update set
  service_type = excluded.service_type,
  category = excluded.category,
  display_name = excluded.display_name,
  description = excluded.description,
  required = excluded.required,
  sort_order = excluded.sort_order,
  template_key = excluded.template_key,
  max_size_mb = excluded.max_size_mb,
  allowed_mime_types = excluded.allowed_mime_types,
  is_active = excluded.is_active;

commit;
