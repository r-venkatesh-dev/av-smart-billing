alter table public.customers
  add column if not exists google_subject text;

create unique index if not exists customers_google_subject_unique
  on public.customers(google_subject)
  where google_subject is not null;

create index if not exists customers_email_lower_idx
  on public.customers(lower(email));

alter table public.plans
  add column if not exists max_products integer check (max_products is null or max_products > 0),
  add column if not exists is_free_plan boolean not null default false;

alter table public.licenses
  add column if not exists max_products integer check (max_products is null or max_products > 0),
  add column if not exists is_free_plan boolean not null default false;

create table if not exists public.client_auth_sessions (
  id uuid primary key default gen_random_uuid(),
  client text not null check (client in ('MOBILE', 'DESKTOP')),
  device_fingerprint text not null,
  device_name text not null,
  status text not null default 'PENDING' check (status in ('PENDING', 'COMPLETED', 'FAILED', 'CONSUMED')),
  grant_payload jsonb,
  signed_payload jsonb,
  backup_key_seed text,
  error_message text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists client_auth_sessions_expires_idx
  on public.client_auth_sessions(expires_at);

alter table public.client_auth_sessions enable row level security;
revoke all on public.client_auth_sessions from anon, authenticated;

insert into public.plans (
  name,
  description,
  max_devices,
  validation_window_days,
  price_in_paise,
  interval,
  status,
  allow_online_billing,
  allow_cloud_backup,
  allow_reports_exports,
  is_publicly_visible,
  max_products,
  is_free_plan,
  features
)
select
  'Free Starter',
  'Free unlimited offline billing with POS, local invoices, reports, and up to 50 products.',
  5,
  365,
  0,
  'YEAR',
  'ACTIVE',
  false,
  false,
  true,
  false,
  50,
  true,
  array[
    'Offline Quick POS & Billing',
    'Local Invoices & Thermal/PDF Print',
    'Reports & Exports',
    'Up to 50 Products',
    'Unlimited Validity'
  ]::text[]
where not exists (
  select 1 from public.plans where is_free_plan = true
);
