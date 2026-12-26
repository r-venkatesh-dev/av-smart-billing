-- Add Firebase Cloud Messaging (FCM) push token columns to activated devices.

alter table public.devices
  add column if not exists fcm_token text,
  add column if not exists fcm_platform text not null default 'ANDROID',
  add column if not exists fcm_updated_at timestamptz;

create index if not exists devices_active_fcm_token_idx
  on public.devices (license_id, fcm_token)
  where status = 'ACTIVE' and fcm_token is not null;
