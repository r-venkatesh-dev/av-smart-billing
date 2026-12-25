import "server-only";

import { cookies } from "next/headers";
import { getCurrentAdmin, type AdminRole } from "@/lib/auth/authorization";
import {
  readUnverifiedGrantMeta,
  verifyLicenseGrant,
  type LicenseGrant,
} from "@/lib/license-signing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const LICENSE_COOKIE = "avsb_license";

export async function getLicensedSession(): Promise<LicenseGrant | null> {
  const token = (await cookies()).get(LICENSE_COOKIE)?.value;
  if (!token) return null;
  try {
    const grant = await verifyLicenseGrant(token);
    const admin = createAdminClient();
    const [license, device] = await Promise.all([
      admin
        .from("licenses")
        .select(
          "status, expires_at, allow_online_billing, allow_cloud_backup, allow_reports_exports, is_free_plan, max_products, customers(status), plans(status, allow_online_billing, allow_cloud_backup, allow_reports_exports, is_free_plan, max_products)",
        )
        .eq("id", grant.licenseId)
        .maybeSingle(),
      admin
        .from("devices")
        .select("status, license_id")
        .eq("id", grant.deviceId)
        .maybeSingle(),
    ]);
    const customer = Array.isArray(license.data?.customers)
      ? license.data.customers[0]
      : license.data?.customers;
    const plan = Array.isArray(license.data?.plans)
      ? license.data.plans[0]
      : license.data?.plans;
    if (
      !license.data ||
      license.data.status !== "ACTIVE" ||
      new Date(license.data.expires_at) <= new Date() ||
      customer?.status !== "ACTIVE" ||
      plan?.status !== "ACTIVE" ||
      !device.data ||
      device.data.status !== "ACTIVE" ||
      device.data.license_id !== grant.licenseId
    ) {
      return null;
    }
    const isFreePlan =
      license.data.is_free_plan === true || plan?.is_free_plan === true;
    const maxProducts =
      typeof license.data.max_products === "number"
        ? license.data.max_products
        : typeof plan?.max_products === "number"
          ? plan.max_products
          : null;
    return {
      ...grant,
      allowOnlineBilling:
        license.data.allow_online_billing === true &&
        plan?.allow_online_billing === true,
      allowCloudBackup:
        license.data.allow_cloud_backup === true &&
        plan?.allow_cloud_backup === true,
      allowReportsExports:
        grant.allowReportsExports &&
        license.data.allow_reports_exports === true &&
        plan?.allow_reports_exports === true,
      isFreePlan,
      maxProducts,
    };
  } catch {
    return null;
  }
}

export async function getExpiredPaidLicenseFromCookie(): Promise<{
  licenseId: string;
  customerName: string;
  planName: string;
  expiresAt: string;
} | null> {
  const token = (await cookies()).get(LICENSE_COOKIE)?.value;
  if (!token) return null;
  const meta = readUnverifiedGrantMeta(token);
  if (!meta || meta.isFreePlan) return null;

  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("licenses")
      .select("id, status, expires_at, is_free_plan, plans(name, is_free_plan)")
      .eq("id", meta.licenseId)
      .maybeSingle();
    if (!data) return null;
    const plan = Array.isArray(data.plans) ? data.plans[0] : data.plans;
    if (data.is_free_plan === true || plan?.is_free_plan === true) return null;
    if (
      data.status === "EXPIRED" ||
      (data.status === "ACTIVE" && new Date(data.expires_at) <= new Date())
    ) {
      return {
        licenseId: data.id,
        customerName: meta.customerName,
        planName: plan?.name ?? meta.planName,
        expiresAt: data.expires_at,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function getBillingAccess() {
  const admin = await getCurrentAdmin();
  if (admin) {
    return {
      kind: "admin" as const,
      actorId: admin.id,
      displayName: admin.fullName,
      role: admin.role,
      licenseId: null,
      allowOnlineBilling: true,
      allowCloudBackup: true,
      allowReportsExports: true,
      isFreePlan: false,
      maxProducts: null as number | null,
    };
  }
  const license = await getLicensedSession();
  if (!license) return null;
  const privileged = createAdminClient();
  const row = await privileged
    .from("licenses")
    .select("created_by")
    .eq("id", license.licenseId)
    .single();
  if (row.error) return null;
  return {
    kind: "license" as const,
    actorId: row.data.created_by,
    displayName: license.customerName,
    role: "LICENSED" as const,
    licenseId: license.licenseId,
    allowOnlineBilling: license.allowOnlineBilling,
    allowCloudBackup: license.allowCloudBackup,
    allowReportsExports: license.allowReportsExports,
    isFreePlan: license.isFreePlan === true,
    maxProducts: license.maxProducts ?? null,
  };
}

export async function requireBillingAccess(allowedAdminRoles?: readonly AdminRole[]) {
  const access = await getBillingAccess();
  if (!access) throw new Error("Billing authorization required");
  if (access.kind === "admin" && allowedAdminRoles && !allowedAdminRoles.includes(access.role)) {
    throw new Error("Insufficient permissions");
  }
  return access;
}

export async function createBillingDataClient() {
  const access = await requireBillingAccess();
  return access.kind === "license" ? createAdminClient() : createSupabaseServerClient();
}
