-- Description: Enforce single-use Free Trial plan per mobile number and per device.

create or replace function public.activate_license(
  p_license_key_hash text,
  p_fingerprint_hash text,
  p_fingerprint_hint text,
  p_device_name text,
  p_ip_address inet default null,
  p_user_agent text default null
) returns table (
  license_id uuid, device_id uuid, customer_name text, plan_name text,
  expires_at timestamptz, validation_window_days integer, max_devices integer
)
language plpgsql security definer set search_path = '' as $$
declare
  v_license public.licenses;
  v_customer public.customers;
  v_plan public.plans;
  v_device public.devices;
  v_active_count integer;
begin
  select * into v_license from public.licenses where license_key_hash = p_license_key_hash for update;
  if not found then raise exception using message = 'Invalid license key', errcode = 'P0001'; end if;

  select * into v_customer from public.customers where id = v_license.customer_id;
  select * into v_plan from public.plans where id = v_license.plan_id;

  if v_license.expires_at <= now() and v_license.status = 'ACTIVE' then
    update public.licenses set status = 'EXPIRED' where id = v_license.id;
    v_license.status := 'EXPIRED';
  end if;
  if v_customer.status <> 'ACTIVE' then
    insert into public.license_activations (license_id, event, success, failure_code, ip_address, user_agent) values (v_license.id, 'REJECTED', false, 'CUSTOMER_INACTIVE', p_ip_address, p_user_agent);
    raise exception using message = 'Customer account is inactive', errcode = 'P0001';
  end if;
  if v_plan.status <> 'ACTIVE' then
    insert into public.license_activations (license_id, event, success, failure_code, ip_address, user_agent) values (v_license.id, 'REJECTED', false, 'PLAN_INACTIVE', p_ip_address, p_user_agent);
    raise exception using message = 'License plan is inactive', errcode = 'P0001';
  end if;
  if v_license.status <> 'ACTIVE' then
    insert into public.license_activations (license_id, event, success, failure_code, ip_address, user_agent) values (v_license.id, 'REJECTED', false, 'LICENSE_' || v_license.status::text, p_ip_address, p_user_agent);
    raise exception using message = 'License is ' || lower(v_license.status::text), errcode = 'P0001';
  end if;

  -- Free Trial single-use check: If activating a Free Trial plan, ensure this device has not activated any other Free Trial before
  if (v_plan.price_in_paise = 0 or lower(v_plan.name) like '%trial%' or lower(v_plan.name) like '%free%') then
    if exists (
      select 1
      from public.devices d
      join public.licenses l on l.id = d.license_id
      join public.plans p on p.id = l.plan_id
      where d.fingerprint_hash = p_fingerprint_hash
        and l.id <> v_license.id
        and (p.price_in_paise = 0 or lower(p.name) like '%trial%' or lower(p.name) like '%free%')
    ) then
      insert into public.license_activations (license_id, event, success, failure_code, ip_address, user_agent, metadata)
      values (v_license.id, 'REJECTED', false, 'FREE_TRIAL_ALREADY_USED_ON_DEVICE', p_ip_address, p_user_agent, jsonb_build_object('fingerprint_hint', p_fingerprint_hint, 'device_name', p_device_name));
      raise exception using message = 'You have already used your Free Trail Plan, Please choose other plan', errcode = 'P0001';
    end if;
  end if;

  select * into v_device from public.devices d where d.license_id = v_license.id and d.fingerprint_hash = p_fingerprint_hash and d.status = 'ACTIVE' limit 1 for update;
  if found then
    update public.devices set device_name = p_device_name, last_validated_at = now() where id = v_device.id returning * into v_device;
  else
    select count(*) into v_active_count from public.devices d where d.license_id = v_license.id and d.status = 'ACTIVE';
    if v_active_count >= v_license.max_devices then
      insert into public.license_activations (license_id, event, success, failure_code, ip_address, user_agent, metadata) values (v_license.id, 'REJECTED', false, 'DEVICE_LIMIT_REACHED', p_ip_address, p_user_agent, jsonb_build_object('device_name', p_device_name));
      raise exception using message = 'Device limit reached. Ask the administrator to deactivate an old device.', errcode = 'P0001';
    end if;
    select * into v_device from public.devices d where d.license_id = v_license.id and d.fingerprint_hash = p_fingerprint_hash and d.status = 'DEACTIVATED' order by d.created_at desc limit 1 for update;
    if found then
      update public.devices set status = 'ACTIVE', device_name = p_device_name, fingerprint_hint = p_fingerprint_hint, activated_at = now(), last_validated_at = now(), deactivated_at = null where id = v_device.id returning * into v_device;
    else
      insert into public.devices (license_id, fingerprint_hash, fingerprint_hint, device_name) values (v_license.id, p_fingerprint_hash, p_fingerprint_hint, p_device_name) returning * into v_device;
    end if;
  end if;

  update public.licenses set last_validated_at = now() where id = v_license.id;
  insert into public.license_activations (license_id, device_id, event, success, ip_address, user_agent, metadata) values (v_license.id, v_device.id, 'ACTIVATED', true, p_ip_address, p_user_agent, jsonb_build_object('device_name', p_device_name));
  return query select v_license.id, v_device.id, v_customer.company_name, v_plan.name, v_license.expires_at, v_license.validation_window_days, v_license.max_devices;
end; $$;

create or replace function public.finalize_free_subscription(
  p_subscription_order_id uuid,
  p_license_key_hash text,
  p_license_key_hint text,
  p_license_key_ciphertext text,
  p_expires_at timestamptz,
  p_created_by uuid
)
returns table (customer_id uuid, license_id uuid, already_completed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  purchase public.subscription_orders%rowtype;
  selected_plan public.plans%rowtype;
  resolved_customer_id uuid;
  resolved_license_id uuid;
begin
  select * into purchase from public.subscription_orders
  where id = p_subscription_order_id for update;

  if not found then raise exception 'Subscription order not found'; end if;
  if purchase.amount_in_paise <> 0 then raise exception 'Selected subscription is not free'; end if;
  if purchase.razorpay_order_id is not null or purchase.latest_razorpay_payment_id is not null then
    raise exception 'Free subscription cannot have Razorpay references';
  end if;
  if purchase.status = 'PAID' then
    return query select purchase.customer_id, purchase.license_id, true;
    return;
  end if;
  if purchase.status <> 'CREATED' then raise exception 'Free subscription cannot be completed'; end if;

  select * into selected_plan from public.plans
  where id = purchase.plan_id and status = 'ACTIVE' and price_in_paise = 0;
  if not found then raise exception 'Selected free plan is no longer active'; end if;

  -- Ensure this mobile number has not previously generated or used a free trial license
  if exists (
    select 1
    from public.subscription_orders so
    where (so.phone = purchase.phone or right(regexp_replace(so.phone, '\D', '', 'g'), 10) = right(regexp_replace(purchase.phone, '\D', '', 'g'), 10))
      and so.id <> purchase.id
      and so.status in ('PAID', 'PAYMENT_CAPTURED')
      and so.license_id is not null
      and so.amount_in_paise = 0
  ) or exists (
    select 1
    from public.customers c
    join public.licenses l on l.customer_id = c.id
    join public.plans p on p.id = l.plan_id
    where (c.phone = purchase.phone or right(regexp_replace(c.phone, '\D', '', 'g'), 10) = right(regexp_replace(purchase.phone, '\D', '', 'g'), 10))
      and (p.price_in_paise = 0 or lower(p.name) like '%trial%' or lower(p.name) like '%free%')
  ) then
    raise exception 'You have already used your Free Trail Plan, Please choose other plan';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(lower(purchase.email), 0));
  select id into resolved_customer_id from public.customers
  where lower(email) = lower(purchase.email) order by created_at limit 1 for update;

  if resolved_customer_id is null then
    insert into public.customers (company_name, contact_person, email, phone, address, gstin)
    values (purchase.company_name, purchase.contact_person, lower(purchase.email), purchase.phone, purchase.address, purchase.gstin)
    returning id into resolved_customer_id;
  else
    update public.customers set company_name = purchase.company_name,
      contact_person = purchase.contact_person, phone = purchase.phone,
      address = purchase.address, gstin = purchase.gstin, status = 'ACTIVE'
    where id = resolved_customer_id;
  end if;

  insert into public.licenses (
    customer_id, plan_id, license_key_hash, license_key_hint, license_key_ciphertext,
    max_devices, validation_window_days, allow_online_billing,
    allow_cloud_backup, allow_reports_exports, status, expires_at, created_by
  ) values (
    resolved_customer_id, purchase.plan_id, p_license_key_hash, p_license_key_hint, p_license_key_ciphertext,
    selected_plan.max_devices, selected_plan.validation_window_days,
    selected_plan.allow_online_billing, selected_plan.allow_cloud_backup,
    selected_plan.allow_reports_exports, 'ACTIVE', p_expires_at, p_created_by
  ) returning id into resolved_license_id;

  update public.subscription_orders set customer_id = resolved_customer_id,
    license_id = resolved_license_id, status = 'PAID', paid_at = now(),
    failure_code = null, failure_description = null
  where id = purchase.id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after_data)
  values (p_created_by, 'FREE_SUBSCRIPTION_COMPLETED', 'license', resolved_license_id,
    jsonb_build_object('subscription_order_id', purchase.id, 'free_plan', true));

  return query select resolved_customer_id, resolved_license_id, false;
end;
$$;

revoke all on function public.activate_license(text, text, text, text, inet, text) from public, anon, authenticated;
grant execute on function public.activate_license(text, text, text, text, inet, text) to service_role;

revoke all on function public.finalize_free_subscription(uuid, text, text, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.finalize_free_subscription(uuid, text, text, text, timestamptz, uuid) to service_role;

notify pgrst, 'reload schema';
