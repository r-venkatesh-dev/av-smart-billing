import { SignJWT, importPKCS8 } from "jose";
import { createAdminClient } from "@/lib/supabase/admin";

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";

type CachedAccessToken = {
  token: string;
  expiresAtMs: number;
};

let cachedAccessToken: CachedAccessToken | null = null;

function cleanEnv(raw: string | undefined): string {
  return (raw ?? "").trim().replace(/^["']|["']$/g, "").trim();
}

function getFirebaseCredentials() {
  const projectId = cleanEnv(process.env.FIREBASE_PROJECT_ID);
  const clientEmail = cleanEnv(process.env.FIREBASE_CLIENT_EMAIL);
  const privateKey = cleanEnv(process.env.FIREBASE_PRIVATE_KEY).replace(
    /\\n/g,
    "\n",
  );
  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }
  return { projectId, clientEmail, privateKey };
}

export function isFcmConfigured(): boolean {
  return getFirebaseCredentials() !== null;
}

async function getAccessToken(creds: {
  clientEmail: string;
  privateKey: string;
}): Promise<string> {
  const now = Date.now();
  if (cachedAccessToken && cachedAccessToken.expiresAtMs - 60_000 > now) {
    return cachedAccessToken.token;
  }

  const key = await importPKCS8(creds.privateKey, "RS256");
  const nowSec = Math.floor(now / 1000);
  const assertion = await new SignJWT({ scope: FCM_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(creds.clientEmail)
    .setSubject(creds.clientEmail)
    .setAudience(OAUTH_TOKEN_URL)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + 3600)
    .sign(key);

  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Google OAuth token error (${response.status}): ${text}`);
  }

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new Error("Missing access_token in Google OAuth response.");
  }

  cachedAccessToken = {
    token: data.access_token,
    expiresAtMs: now + (data.expires_in ?? 3600) * 1000,
  };
  return data.access_token;
}

export async function sendPushToLicenseDevices(
  licenseId: string,
  payload: {
    title: string;
    body: string;
    data?: Record<string, string>;
  },
): Promise<{ sent: number; failed: number }> {
  const creds = getFirebaseCredentials();
  if (!creds) return { sent: 0, failed: 0 };

  const supabase = createAdminClient();
  const { data: devices } = await supabase
    .from("devices")
    .select("id, fcm_token")
    .eq("license_id", licenseId)
    .eq("status", "ACTIVE")
    .not("fcm_token", "is", null);

  const targets = (devices ?? []).filter(
    (row): row is { id: string; fcm_token: string } =>
      typeof row.fcm_token === "string" && row.fcm_token.trim().length > 0,
  );

  if (targets.length === 0) return { sent: 0, failed: 0 };

  const accessToken = await getAccessToken(creds);
  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(
    creds.projectId,
  )}/messages:send`;

  let sent = 0;
  let failed = 0;
  const staleDeviceIds: string[] = [];

  for (const device of targets) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token: device.fcm_token,
            notification: {
              title: payload.title,
              body: payload.body,
            },
            data: payload.data ?? {},
            android: {
              priority: "HIGH",
              notification: {
                channel_id: "avsb_general",
                icon: "ic_launcher",
              },
            },
          },
        }),
      });

      if (res.ok) {
        sent += 1;
      } else {
        failed += 1;
        const errBody = await res.text().catch(() => "");
        if (
          res.status === 404 ||
          errBody.includes("UNREGISTERED") ||
          errBody.includes("Requested entity was not found")
        ) {
          staleDeviceIds.push(device.id);
        }
      }
    } catch {
      failed += 1;
    }
  }

  if (staleDeviceIds.length > 0) {
    await supabase
      .from("devices")
      .update({ fcm_token: null, fcm_updated_at: new Date().toISOString() })
      .in("id", staleDeviceIds);
  }

  return { sent, failed };
}
