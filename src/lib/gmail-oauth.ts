import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { requireBillingAccess } from "@/lib/billing-access";
import { getServerEnv } from "@/lib/env";
import { verifyLicenseGrant } from "@/lib/license-signing";
import { createAdminClient } from "@/lib/supabase/admin";

const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "openid",
  "email",
] as const;

export class GmailIntegrationError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "GmailIntegrationError";
  }
}

export interface GmailConnectionSummary {
  connected: boolean;
  email: string | null;
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
  lastSyncedAt: string | null;
  lastError: string;
  connectedBySource: "WEB" | "MOBILE" | null;
}

interface OAuthStatePayload {
  businessId: string;
  source: "web" | "mobile";
  nonce: string;
  expiresAtMs: number;
}

interface MobileConnectTokenPayload {
  businessId: string;
  licenseId: string;
  deviceId: string;
  expiresAtMs: number;
}

function encryptionKey() {
  return Buffer.from(getServerEnv().LICENSE_KEY_ENCRYPTION_KEY, "hex");
}

export function encryptSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((part) => part.toString("base64url"))
    .join(".");
}

export function decryptSecret(value: string): string {
  const parts = value.split(".");
  if (parts.length !== 3) {
    throw new GmailIntegrationError("Stored Gmail credentials are invalid.", 500);
  }
  const [iv, tag, encrypted] = parts.map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

function sanitizeEnvSecret(raw: string | undefined): string {
  return (raw ?? "").trim().replace(/^["']|["']$/g, "").trim();
}

export function getGoogleOAuthConfig() {
  const clientId = sanitizeEnvSecret(process.env.GOOGLE_OAUTH_CLIENT_ID);
  const clientSecret = sanitizeEnvSecret(process.env.GOOGLE_OAUTH_CLIENT_SECRET);
  const redirectUriOverride = sanitizeEnvSecret(process.env.GOOGLE_OAUTH_REDIRECT_URI) || null;
  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    redirectUriOverride,
  };
}

function requireGoogleOAuthConfig() {
  const config = getGoogleOAuthConfig();
  if (!config.configured) {
    throw new GmailIntegrationError(
      "Google OAuth credentials are not configured on the server.",
      503,
    );
  }
  return config;
}

export function resolveRequestOrigin(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (host) {
    const normalizedHost = host.startsWith("0.0.0.0:")
      ? `localhost:${host.slice("0.0.0.0:".length)}`
      : host;
    const proto =
      forwardedProto ||
      (normalizedHost.startsWith("localhost") || normalizedHost.startsWith("127.0.0.1")
        ? "http"
        : "https");
    return `${proto}://${normalizedHost}`;
  }
  const url = new URL(request.url);
  if (url.hostname === "0.0.0.0") {
    url.hostname = "localhost";
  }
  return url.origin;
}

export function resolveGmailRedirectUri(request: Request): string {
  const config = getGoogleOAuthConfig();
  if (config.redirectUriOverride) return config.redirectUriOverride;
  return `${resolveRequestOrigin(request)}/api/integrations/gmail/callback`;
}

export function createGmailOAuthState(
  businessId: string,
  source: "web" | "mobile",
  ttlSeconds = 900,
): string {
  const payload: OAuthStatePayload = {
    businessId,
    source,
    nonce: randomBytes(16).toString("hex"),
    expiresAtMs: Date.now() + ttlSeconds * 1000,
  };
  return encryptSecret(JSON.stringify(payload));
}

export function verifyGmailOAuthState(state: string): OAuthStatePayload {
  try {
    const payload = JSON.parse(decryptSecret(state)) as Partial<OAuthStatePayload>;
    if (
      !payload.businessId ||
      (payload.source !== "web" && payload.source !== "mobile") ||
      typeof payload.expiresAtMs !== "number" ||
      Date.now() > payload.expiresAtMs
    ) {
      throw new Error("Expired or invalid state");
    }
    return payload as OAuthStatePayload;
  } catch {
    throw new GmailIntegrationError(
      "The Gmail sign-in session expired or could not be verified. Please try again.",
      400,
    );
  }
}

export function createMobileGmailConnectToken(
  input: { businessId: string; licenseId: string; deviceId: string },
  ttlSeconds = 900,
): string {
  const payload: MobileConnectTokenPayload = {
    businessId: input.businessId,
    licenseId: input.licenseId,
    deviceId: input.deviceId,
    expiresAtMs: Date.now() + ttlSeconds * 1000,
  };
  return encryptSecret(JSON.stringify(payload));
}

export function verifyMobileGmailConnectToken(token: string): MobileConnectTokenPayload {
  try {
    const payload = JSON.parse(decryptSecret(token)) as Partial<MobileConnectTokenPayload>;
    if (
      !payload.businessId ||
      !payload.licenseId ||
      !payload.deviceId ||
      typeof payload.expiresAtMs !== "number" ||
      Date.now() > payload.expiresAtMs
    ) {
      throw new Error("Expired or invalid mobile connect token");
    }
    return payload as MobileConnectTokenPayload;
  } catch {
    throw new GmailIntegrationError(
      "This Gmail connection link expired. Please tap Connect your Gmail again in the mobile app.",
      401,
    );
  }
}

export async function resolveWebBusinessForGmail(): Promise<{
  businessId: string;
  companyName: string;
}> {
  let access;
  try {
    access = await requireBillingAccess(["OWNER", "ADMIN"]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Authentication required.";
    const status = message.includes("permissions") ? 403 : 401;
    throw new GmailIntegrationError(message, status);
  }

  const supabase = createAdminClient();
  let query = supabase
    .from("billing_businesses")
    .select("id, company_name")
    .eq("status", "ACTIVE")
    .order("created_at")
    .limit(1);
  query =
    access.kind === "license"
      ? query.eq("license_id", access.licenseId)
      : query.eq("created_by", access.actorId);

  const { data, error } = await query.maybeSingle();
  if (error) throw new GmailIntegrationError(error.message, 500);
  if (!data) {
    throw new GmailIntegrationError(
      "Set up your billing workspace in Business Settings before connecting Gmail.",
      409,
    );
  }
  return { businessId: data.id, companyName: data.company_name };
}

export async function resolveMobileBusinessForGmail(request: Request): Promise<{
  businessId: string;
  companyName: string;
  licenseId: string;
  deviceId: string;
}> {
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    throw new GmailIntegrationError("Mobile license authorization is required.", 401);
  }

  let grant;
  try {
    grant = await verifyLicenseGrant(authorization.slice(7), "MOBILE");
  } catch {
    throw new GmailIntegrationError("The mobile license requires online validation.", 401);
  }

  const supabase = createAdminClient();
  const [license, device] = await Promise.all([
    supabase
      .from("licenses")
      .select("created_by, status, expires_at, customers(company_name, contact_person, email, phone, address, gstin, status), plans(status)")
      .eq("id", grant.licenseId)
      .maybeSingle(),
    supabase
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

  const valid =
    license.data?.status === "ACTIVE" &&
    new Date(license.data.expires_at) > new Date() &&
    customer?.status === "ACTIVE" &&
    plan?.status === "ACTIVE" &&
    device.data?.status === "ACTIVE" &&
    device.data.license_id === grant.licenseId;

  if (!valid || !license.data?.created_by) {
    throw new GmailIntegrationError("This license or device is no longer active.", 403);
  }

  const existing = await supabase
    .from("billing_businesses")
    .select("id, company_name")
    .eq("license_id", grant.licenseId)
    .eq("status", "ACTIVE")
    .maybeSingle();

  if (existing.error) throw new GmailIntegrationError(existing.error.message, 500);
  if (existing.data) {
    return {
      businessId: existing.data.id,
      companyName: existing.data.company_name,
      licenseId: grant.licenseId,
      deviceId: grant.deviceId,
    };
  }

  if (!customer) {
    throw new GmailIntegrationError("Unable to locate business workspace for this license.", 409);
  }

  const provisioned = await supabase
    .from("billing_businesses")
    .insert({
      license_id: grant.licenseId,
      created_by: license.data.created_by,
      company_name: customer.company_name,
      contact_person: customer.contact_person ?? "",
      email: customer.email ?? null,
      phone: customer.phone ?? "",
      address: customer.address ?? "",
      gstin: customer.gstin ?? null,
    })
    .select("id, company_name")
    .single();

  if (provisioned.error || !provisioned.data) {
    throw new GmailIntegrationError(
      "Unable to provision the billing workspace for Gmail connection.",
      500,
    );
  }

  return {
    businessId: provisioned.data.id,
    companyName: provisioned.data.company_name,
    licenseId: grant.licenseId,
    deviceId: grant.deviceId,
  };
}

export function buildGoogleGmailAuthUrl(input: {
  redirectUri: string;
  state: string;
}): string {
  const { clientId } = requireGoogleOAuthConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: GMAIL_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    state: input.state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function completeGoogleGmailCallback(input: {
  code: string;
  redirectUri: string;
  businessId: string;
  source: "web" | "mobile";
}): Promise<{ email: string }> {
  const { clientId, clientSecret } = requireGoogleOAuthConfig();

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });

  const tokenJson = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  } | null;

  if (!tokenRes.ok || !tokenJson?.access_token) {
    const reason = tokenJson?.error_description || tokenJson?.error || "Token exchange failed";
    throw new GmailIntegrationError(`Google sign-in failed: ${reason}`, 400);
  }

  const grantedScopes = new Set(
    (tokenJson.scope ?? "").split(/\s+/).filter(Boolean),
  );
  if (!grantedScopes.has("https://www.googleapis.com/auth/gmail.readonly")) {
    console.warn("Gmail OAuth callback missing gmail.readonly scope", {
      grantedScopes: tokenJson.scope ?? "",
    });
    throw new GmailIntegrationError(
      `Gmail read permission was not granted (Google returned: ${tokenJson.scope || "no scopes"}). On Google's consent screen, make sure to tick the "View your email messages and settings" checkbox before clicking Continue.`,
      400,
    );
  }

  const profile = await fetchGoogleUserEmail(tokenJson.access_token);
  const supabase = createAdminClient();

  const existing = await supabase
    .from("billing_gmail_connections")
    .select("encrypted_refresh_token")
    .eq("business_id", input.businessId)
    .maybeSingle();

  const encryptedRefreshToken = tokenJson.refresh_token
    ? encryptSecret(tokenJson.refresh_token)
    : existing.data?.encrypted_refresh_token;

  if (!encryptedRefreshToken) {
    throw new GmailIntegrationError(
      "Google did not issue offline access permission. Please try connecting again and allow Gmail access.",
      400,
    );
  }

  const expiresAt = tokenJson.expires_in
    ? new Date(Date.now() + tokenJson.expires_in * 1000).toISOString()
    : null;

  const { error } = await supabase.from("billing_gmail_connections").upsert(
    {
      business_id: input.businessId,
      gmail_email: profile.email,
      google_subject: profile.subject,
      encrypted_refresh_token: encryptedRefreshToken,
      encrypted_access_token: encryptSecret(tokenJson.access_token),
      access_token_expires_at: expiresAt,
      scope: tokenJson.scope ?? GMAIL_SCOPES.join(" "),
      status: "CONNECTED",
      last_error: "",
      connected_by_source: input.source === "mobile" ? "MOBILE" : "WEB",
    },
    { onConflict: "business_id" },
  );

  if (error) throw new GmailIntegrationError(error.message, 500);
  return { email: profile.email };
}

async function fetchGoogleUserEmail(
  accessToken: string,
): Promise<{ email: string; subject: string }> {
  const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (userInfoRes.ok) {
    const data = (await userInfoRes.json().catch(() => null)) as {
      email?: string;
      sub?: string;
    } | null;
    if (data?.email) {
      return { email: data.email, subject: data.sub ?? "" };
    }
  }

  const gmailProfileRes = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/profile",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    },
  );
  if (gmailProfileRes.ok) {
    const data = (await gmailProfileRes.json().catch(() => null)) as {
      emailAddress?: string;
    } | null;
    if (data?.emailAddress) {
      return { email: data.emailAddress, subject: "" };
    }
  }

  throw new GmailIntegrationError(
    "Unable to read the signed-in Gmail address from Google.",
    502,
  );
}

export async function getGmailConnectionStatus(
  businessId: string,
): Promise<GmailConnectionSummary> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("billing_gmail_connections")
    .select("gmail_email, status, last_synced_at, last_error, connected_by_source")
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) throw new GmailIntegrationError(error.message, 500);
  if (!data || data.status === "DISCONNECTED") {
    return {
      connected: false,
      email: null,
      status: "DISCONNECTED",
      lastSyncedAt: null,
      lastError: "",
      connectedBySource: null,
    };
  }

  return {
    connected: data.status === "CONNECTED",
    email: data.gmail_email,
    status: data.status as "CONNECTED" | "DISCONNECTED" | "ERROR",
    lastSyncedAt: data.last_synced_at,
    lastError: data.last_error ?? "",
    connectedBySource: (data.connected_by_source as "WEB" | "MOBILE") ?? null,
  };
}

export async function getValidGmailAccessToken(businessId: string): Promise<{
  accessToken: string;
  email: string;
}> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("billing_gmail_connections")
    .select(
      "gmail_email, encrypted_refresh_token, encrypted_access_token, access_token_expires_at, status",
    )
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) throw new GmailIntegrationError(error.message, 500);
  if (!data || data.status === "DISCONNECTED") {
    throw new GmailIntegrationError("No Gmail account is connected yet.", 404);
  }

  const expiresAtMs = data.access_token_expires_at
    ? new Date(data.access_token_expires_at).getTime()
    : 0;
  if (data.encrypted_access_token && expiresAtMs > Date.now() + 60_000) {
    return {
      accessToken: decryptSecret(data.encrypted_access_token),
      email: data.gmail_email,
    };
  }

  const { clientId, clientSecret } = requireGoogleOAuthConfig();
  const refreshToken = decryptSecret(data.encrypted_refresh_token);

  const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  const refreshJson = (await refreshRes.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  } | null;

  if (!refreshRes.ok || !refreshJson?.access_token) {
    const reason =
      refreshJson?.error_description ||
      refreshJson?.error ||
      "Unable to refresh Gmail access token";
    await supabase
      .from("billing_gmail_connections")
      .update({
        status: "ERROR",
        last_error: "Gmail authorization expired or was revoked. Please reconnect.",
      })
      .eq("business_id", businessId);
    throw new GmailIntegrationError(
      `Gmail access expired (${reason}). Please reconnect your Gmail account.`,
      401,
    );
  }

  const nextExpiresAt = refreshJson.expires_in
    ? new Date(Date.now() + refreshJson.expires_in * 1000).toISOString()
    : null;

  await supabase
    .from("billing_gmail_connections")
    .update({
      encrypted_access_token: encryptSecret(refreshJson.access_token),
      access_token_expires_at: nextExpiresAt,
      status: "CONNECTED",
      last_error: "",
    })
    .eq("business_id", businessId);

  return {
    accessToken: refreshJson.access_token,
    email: data.gmail_email,
  };
}

export async function disconnectGmailConnection(businessId: string): Promise<void> {
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("billing_gmail_connections")
    .select("encrypted_refresh_token, encrypted_access_token")
    .eq("business_id", businessId)
    .maybeSingle();

  if (data) {
    const tokenToRevoke = data.encrypted_refresh_token || data.encrypted_access_token;
    if (tokenToRevoke) {
      try {
        const plain = decryptSecret(tokenToRevoke);
        await fetch(
          `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(plain)}`,
          { method: "POST", cache: "no-store" },
        );
      } catch {
        // Best-effort revocation at Google; still remove local connection.
      }
    }
  }

  const { error } = await supabase
    .from("billing_gmail_connections")
    .delete()
    .eq("business_id", businessId);

  if (error) throw new GmailIntegrationError(error.message, 500);
}
