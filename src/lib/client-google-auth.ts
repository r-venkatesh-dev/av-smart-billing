import "server-only";

import { z } from "zod";
import { decryptSecret, encryptSecret, getGoogleOAuthConfig, resolveRequestOrigin } from "@/lib/gmail-oauth";
import { generateLicenseKey, hashLicenseKey, licenseKeyHint } from "@/lib/license-key";
import { encryptLicenseKey } from "@/lib/license-key-vault";
import { getSubscriptionLicenseCreatedBy } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { requiredMobileNumber } from "@/lib/validation/common";

export const FREE_STARTER_EXPIRES_AT = "2099-12-31T23:59:59.999Z";
export const FREE_STARTER_MAX_PRODUCTS = 50;

export class ClientGoogleAuthError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ClientGoogleAuthError";
    this.status = status;
  }
}

export interface GoogleAuthStatePayload {
  v: 1;
  mode: "web" | "client";
  sessionId?: string;
  next?: string;
  exp: number;
}

export interface GoogleRegistrationTokenPayload {
  v: 1;
  email: string;
  sub: string;
  name: string;
  sessionId?: string;
  exp: number;
}

export interface GoogleUserIdentity {
  email: string;
  sub: string;
  name: string;
}

const googleRegistrationInputSchema = z.object({
  companyName: z.string().trim().min(2, "Enter your store or business name (at least 2 characters).").max(160),
  contactPerson: z.string().trim().min(2, "Enter contact person name (at least 2 characters).").max(120),
  phone: z
    .string()
    .trim()
    .transform((value) => {
      const digits = value.replace(/\D/g, "");
      if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
      if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
      return digits;
    })
    .pipe(requiredMobileNumber),
  address: z.string().trim().min(4, "Enter your store address (at least 4 characters).").max(300),
  gstin: z
    .string()
    .trim()
    .max(20, "GSTIN must be 20 characters or fewer.")
    .transform((value) => (value ? value.toUpperCase() : "")),
});

function escapeIlikePattern(value: string): string {
  return value.replace(/([_%\\])/g, "\\$1");
}

export function resolveGoogleLoginRedirectUri(request: Request): string {
  return `${resolveRequestOrigin(request)}/api/auth/google/callback`;
}

export function createGoogleAuthState(input: {
  mode: "web" | "client";
  sessionId?: string;
  next?: string;
}): string {
  const payload: GoogleAuthStatePayload = {
    v: 1,
    mode: input.mode,
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    ...(input.next ? { next: input.next } : {}),
    exp: Date.now() + 15 * 60 * 1000,
  };
  return encryptSecret(JSON.stringify(payload));
}

export function verifyGoogleAuthState(token: string): GoogleAuthStatePayload {
  try {
    const parsed = JSON.parse(decryptSecret(token)) as Partial<GoogleAuthStatePayload>;
    if (
      parsed.v !== 1 ||
      (parsed.mode !== "web" && parsed.mode !== "client") ||
      typeof parsed.exp !== "number" ||
      Date.now() > parsed.exp
    ) {
      throw new ClientGoogleAuthError("Google sign-in session expired. Please try again.", 400);
    }
    return {
      v: 1,
      mode: parsed.mode,
      sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : undefined,
      next: typeof parsed.next === "string" ? parsed.next : undefined,
      exp: parsed.exp,
    };
  } catch (error) {
    if (error instanceof ClientGoogleAuthError) throw error;
    throw new ClientGoogleAuthError("Invalid Google sign-in state. Please try again.", 400);
  }
}

export function createRegistrationToken(input: {
  email: string;
  sub: string;
  name: string;
  sessionId?: string;
}): string {
  const payload: GoogleRegistrationTokenPayload = {
    v: 1,
    email: input.email.trim().toLowerCase(),
    sub: input.sub,
    name: input.name,
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    exp: Date.now() + 30 * 60 * 1000,
  };
  return encryptSecret(JSON.stringify(payload));
}

export function verifyRegistrationToken(token: string): GoogleRegistrationTokenPayload {
  try {
    const parsed = JSON.parse(decryptSecret(token)) as Partial<GoogleRegistrationTokenPayload>;
    if (
      parsed.v !== 1 ||
      typeof parsed.email !== "string" ||
      !parsed.email ||
      typeof parsed.sub !== "string" ||
      !parsed.sub ||
      typeof parsed.exp !== "number" ||
      Date.now() > parsed.exp
    ) {
      throw new ClientGoogleAuthError("Registration link expired. Please sign in with Google again.", 400);
    }
    return {
      v: 1,
      email: parsed.email.trim().toLowerCase(),
      sub: parsed.sub,
      name: typeof parsed.name === "string" ? parsed.name : "",
      sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : undefined,
      exp: parsed.exp,
    };
  } catch (error) {
    if (error instanceof ClientGoogleAuthError) throw error;
    throw new ClientGoogleAuthError("Invalid registration session. Please sign in with Google again.", 400);
  }
}

export function requireGoogleLoginConfig() {
  const config = getGoogleOAuthConfig();
  if (
    !config.configured ||
    config.clientId.includes("your-google-oauth-client-id") ||
    config.clientSecret.includes("your-google-oauth-client-secret")
  ) {
    throw new ClientGoogleAuthError(
      "Google OAuth is not configured on this server. Add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in your deployment environment variables and redeploy.",
      503,
    );
  }
  return config;
}

export function buildGoogleLoginUrl(input: { redirectUri: string; state: string }): string {
  const config = requireGoogleLoginConfig();
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
    state: input.state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleLoginCode(input: {
  code: string;
  redirectUri: string;
}): Promise<GoogleUserIdentity> {
  const config = requireGoogleLoginConfig();
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });

  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    error_description?: string;
    error?: string;
  };
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new ClientGoogleAuthError(
      tokenData.error_description || tokenData.error || "Could not verify Google login code.",
      400,
    );
  }

  const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
    cache: "no-store",
  });
  const userData = (await userRes.json().catch(() => ({}))) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  if (!userRes.ok || !userData.sub || !userData.email) {
    throw new ClientGoogleAuthError("Google did not return an account email address.", 400);
  }
  if (userData.email_verified !== true) {
    throw new ClientGoogleAuthError("Please use a verified Google email address.", 400);
  }

  return {
    email: userData.email.trim().toLowerCase(),
    sub: String(userData.sub).trim(),
    name: typeof userData.name === "string" ? userData.name.trim() : "",
  };
}

export async function findCustomerByGoogle(identity: {
  email: string;
  sub: string;
}): Promise<{ id: string; companyName: string; email: string; status: string } | null> {
  const admin = createAdminClient();
  const normalizedEmail = identity.email.trim().toLowerCase();

  let customer: {
    id: string;
    company_name: string;
    email: string;
    status: string;
    google_subject: string | null;
  } | null = null;

  const bySub = await admin
    .from("customers")
    .select("id, company_name, email, status, google_subject")
    .eq("google_subject", identity.sub)
    .maybeSingle();

  if (bySub.error) {
    throw new ClientGoogleAuthError(`Customer lookup failed: ${bySub.error.message}`, 500);
  }
  if (bySub.data) {
    customer = bySub.data;
  } else {
    const byEmail = await admin
      .from("customers")
      .select("id, company_name, email, status, google_subject")
      .ilike("email", escapeIlikePattern(normalizedEmail))
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (byEmail.error) {
      throw new ClientGoogleAuthError(`Customer lookup failed: ${byEmail.error.message}`, 500);
    }
    customer = byEmail.data ?? null;
  }

  if (!customer) return null;
  if (customer.status !== "ACTIVE") {
    throw new ClientGoogleAuthError("This store account is inactive. Please contact support.", 403);
  }

  if (!customer.google_subject) {
    await admin
      .from("customers")
      .update({ google_subject: identity.sub })
      .eq("id", customer.id)
      .is("google_subject", null);
  }

  return {
    id: customer.id,
    companyName: customer.company_name,
    email: customer.email,
    status: customer.status,
  };
}

export async function resolveCustomerBestLicenseId(customerId: string): Promise<string> {
  const admin = createAdminClient();
  const nowMs = Date.now();

  const existing = await admin
    .from("licenses")
    .select("id, status, expires_at, is_free_plan")
    .eq("customer_id", customerId)
    .eq("status", "ACTIVE")
    .order("expires_at", { ascending: false });

  if (existing.error) {
    throw new ClientGoogleAuthError(`License lookup failed: ${existing.error.message}`, 500);
  }

  const activePaid = (existing.data ?? []).find(
    (lic) => !lic.is_free_plan && new Date(lic.expires_at).getTime() > nowMs,
  );
  if (activePaid) return activePaid.id;

  const activeFree = (existing.data ?? []).find(
    (lic) => Boolean(lic.is_free_plan) && new Date(lic.expires_at).getTime() > nowMs,
  );
  if (activeFree) return activeFree.id;

  const freePlan = await admin
    .from("plans")
    .select(
      "id, max_devices, validation_window_days, allow_online_billing, allow_cloud_backup, allow_reports_exports, max_products",
    )
    .eq("is_free_plan", true)
    .eq("status", "ACTIVE")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (freePlan.error) {
    throw new ClientGoogleAuthError(`Free plan lookup failed: ${freePlan.error.message}`, 500);
  }
  if (!freePlan.data) {
    throw new ClientGoogleAuthError(
      "Free Starter plan is not configured in database. Please run the latest database migration.",
      500,
    );
  }

  const key = generateLicenseKey();
  const createdBy = getSubscriptionLicenseCreatedBy();

  const inserted = await admin
    .from("licenses")
    .insert({
      customer_id: customerId,
      plan_id: freePlan.data.id,
      license_key_hash: hashLicenseKey(key),
      license_key_hint: licenseKeyHint(key),
      license_key_ciphertext: encryptLicenseKey(key),
      max_devices: Math.max(freePlan.data.max_devices ?? 5, 5),
      validation_window_days: freePlan.data.validation_window_days ?? 365,
      allow_online_billing: false,
      allow_cloud_backup: false,
      allow_reports_exports: true,
      is_free_plan: true,
      max_products: freePlan.data.max_products ?? FREE_STARTER_MAX_PRODUCTS,
      expires_at: FREE_STARTER_EXPIRES_AT,
      status: "ACTIVE",
      created_by: createdBy,
    })
    .select("id")
    .single();

  if (inserted.error || !inserted.data) {
    throw new ClientGoogleAuthError(
      `Could not provision Free Starter license: ${inserted.error?.message ?? "Unknown error"}`,
      500,
    );
  }

  return inserted.data.id;
}

export async function registerGoogleCustomerAndProvisionFree(input: {
  email: string;
  googleSubject: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  address: string;
  gstin?: string;
}): Promise<{ customerId: string; licenseId: string }> {
  const parsed = googleRegistrationInputSchema.safeParse({
    companyName: input.companyName,
    contactPerson: input.contactPerson,
    phone: input.phone,
    address: input.address,
    gstin: input.gstin ?? "",
  });
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new ClientGoogleAuthError(firstIssue?.message ?? "Check your store details and try again.", 400);
  }

  const existing = await findCustomerByGoogle({ email: input.email, sub: input.googleSubject });
  if (existing) {
    const licenseId = await resolveCustomerBestLicenseId(existing.id);
    return { customerId: existing.id, licenseId };
  }

  const admin = createAdminClient();
  const insertedCustomer = await admin
    .from("customers")
    .insert({
      company_name: parsed.data.companyName,
      contact_person: parsed.data.contactPerson,
      email: input.email.trim().toLowerCase(),
      phone: parsed.data.phone,
      address: parsed.data.address,
      gstin: parsed.data.gstin || null,
      status: "ACTIVE",
      google_subject: input.googleSubject,
    })
    .select("id")
    .single();

  if (insertedCustomer.error || !insertedCustomer.data) {
    throw new ClientGoogleAuthError(
      `Could not register store account: ${insertedCustomer.error?.message ?? "Unknown error"}`,
      500,
    );
  }

  const licenseId = await resolveCustomerBestLicenseId(insertedCustomer.data.id);
  return { customerId: insertedCustomer.data.id, licenseId };
}

export async function isLicensePaidSyncAllowed(licenseId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("licenses")
    .select("id, status, expires_at, is_free_plan, allow_online_billing")
    .eq("id", licenseId)
    .maybeSingle();

  if (error || !data) return false;
  if (data.status !== "ACTIVE") return false;
  if (new Date(data.expires_at).getTime() <= Date.now()) return false;
  return !data.is_free_plan && Boolean(data.allow_online_billing);
}
