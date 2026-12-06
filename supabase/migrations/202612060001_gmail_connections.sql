create table public.billing_gmail_connections (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.billing_businesses(id) on delete cascade,
  gmail_email text not null check (char_length(gmail_email) between 3 and 320),
  google_subject text not null default '',
  encrypted_refresh_token text not null,
  encrypted_access_token text not null default '',
  access_token_expires_at timestamptz,
  scope text not null default '',
  status text not null default 'CONNECTED' check (status in ('CONNECTED', 'DISCONNECTED', 'ERROR')),
  last_error text not null default '',
  last_synced_at timestamptz,
  connected_by_source text not null default 'WEB' check (connected_by_source in ('WEB', 'MOBILE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index billing_gmail_connections_business_idx on public.billing_gmail_connections(business_id);

create trigger billing_gmail_connections_set_updated_at
  before update on public.billing_gmail_connections
  for each row execute function public.set_updated_at();

alter table public.billing_gmail_connections enable row level security;

create policy billing_gmail_connections_admin_access on public.billing_gmail_connections
  for all to authenticated
  using (
    exists (
      select 1 from public.billing_businesses b
      where b.id = business_id and b.created_by = auth.uid()
    )
    and public.is_active_admin()
  )
  with check (
    exists (
      select 1 from public.billing_businesses b
      where b.id = business_id and b.created_by = auth.uid()
    )
    and public.is_active_admin(array['OWNER','ADMIN','SUPPORT']::public.admin_role[])
  );

revoke all on public.billing_gmail_connections from anon;
grant select, insert, update, delete on public.billing_gmail_connections to authenticated;
