alter table public.billing_invoices
  add column if not exists external_source text not null default 'DIRECT'
    check (external_source in ('DIRECT', 'SWIGGY', 'ZOMATO')),
  add column if not exists external_message_id text,
  add column if not exists external_order_id text;

create unique index if not exists billing_invoices_external_message_unique
  on public.billing_invoices(business_id, external_message_id)
  where external_message_id is not null;

create index if not exists billing_invoices_external_source_idx
  on public.billing_invoices(business_id, external_source, issued_at desc);
