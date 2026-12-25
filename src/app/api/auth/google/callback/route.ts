import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ClientGoogleAuthError,
  createRegistrationToken,
  exchangeGoogleLoginCode,
  findCustomerByGoogle,
  resolveCustomerBestLicenseId,
  resolveGoogleLoginRedirectUri,
  verifyGoogleAuthState,
  type GoogleAuthStatePayload,
} from "@/lib/client-google-auth";
import { resolveRequestOrigin } from "@/lib/gmail-oauth";
import { activateLicenseRecordById } from "@/lib/license-service";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderClientAuthResultPage(input: {
  ok: boolean;
  title: string;
  message: string;
  email?: string;
  planName?: string;
}) {
  const badgeBg = input.ok ? "#dcfce7" : "#fee2e2";
  const badgeColor = input.ok ? "#15803d" : "#b91c1c";
  const badgeText = input.ok ? "Signed In" : "Sign-In Not Completed";
  const metaPills = [input.email, input.planName]
    .filter((v): v is string => Boolean(v))
    .map((v) => `<div class="pill">${escapeHtml(v)}</div>`)
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(input.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; display: grid; place-items: center; min-height: 100vh; }
    .card { max-width: 420px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 28px; box-shadow: 0 12px 30px rgba(15,23,42,0.08); text-align: center; }
    .badge { display: inline-block; padding: 5px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: ${badgeBg}; color: ${badgeColor}; margin-bottom: 14px; }
    h1 { font-size: 21px; margin: 0 0 10px; color: #004d40; }
    p { font-size: 14px; line-height: 1.55; color: #475569; margin: 0 0 16px; }
    .pills { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-bottom: 14px; }
    .pill { display: inline-block; padding: 6px 12px; border-radius: 999px; background: #e6f4f2; color: #004d40; font-weight: 700; font-size: 13px; word-break: break-all; }
    .hint { font-size: 12px; color: #64748b; background: #f1f5f9; border-radius: 10px; padding: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">${badgeText}</span>
    <h1>${escapeHtml(input.title)}</h1>
    ${metaPills ? `<div class="pills">${metaPills}</div>` : ""}
    <p>${escapeHtml(input.message)}</p>
    <div class="hint">Switch back to <strong>AV Smartbilling</strong>. Your app will continue automatically.</div>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: input.ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function markClientSessionFailed(sessionId: string | undefined, message: string) {
  if (!sessionId) return;
  const admin = createAdminClient();
  await admin
    .from("client_auth_sessions")
    .update({ status: "FAILED", error_message: message })
    .eq("id", sessionId)
    .eq("status", "PENDING");
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = resolveRequestOrigin(request);
  const stateParam = url.searchParams.get("state")?.trim() ?? "";
  const code = url.searchParams.get("code")?.trim() ?? "";
  const googleError = url.searchParams.get("error")?.trim() ?? "";

  let state: GoogleAuthStatePayload;
  try {
    if (!stateParam) {
      throw new ClientGoogleAuthError("Missing Google sign-in state parameter.", 400);
    }
    state = verifyGoogleAuthState(stateParam);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid Google sign-in state.";
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
  }

  if (googleError) {
    const message =
      googleError === "access_denied"
        ? "Google sign-in was cancelled before completing."
        : `Google sign-in failed (${googleError}).`;
    if (state.mode === "client") {
      await markClientSessionFailed(state.sessionId, message);
      return renderClientAuthResultPage({ ok: false, title: "Sign-In Cancelled", message });
    }
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
  }

  if (!code) {
    const message = "Google did not return an authorization code.";
    if (state.mode === "client") {
      await markClientSessionFailed(state.sessionId, message);
      return renderClientAuthResultPage({ ok: false, title: "Sign-In Failed", message });
    }
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
  }

  try {
    const redirectUri = resolveGoogleLoginRedirectUri(request);
    const identity = await exchangeGoogleLoginCode({ code, redirectUri });
    const customer = await findCustomerByGoogle({ email: identity.email, sub: identity.sub });

    if (!customer) {
      const registrationToken = createRegistrationToken({
        email: identity.email,
        sub: identity.sub,
        name: identity.name,
        sessionId: state.mode === "client" ? state.sessionId : undefined,
      });

      if (state.mode === "client") {
        return NextResponse.redirect(
          `${origin}/register-store?token=${encodeURIComponent(registrationToken)}`,
        );
      }
      return NextResponse.redirect(
        `${origin}/login?register=${encodeURIComponent(registrationToken)}`,
      );
    }

    const licenseId = await resolveCustomerBestLicenseId(customer.id);
    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const userAgent = request.headers.get("user-agent") ?? null;

    if (state.mode === "client") {
      if (!state.sessionId) {
        throw new ClientGoogleAuthError("Missing mobile/desktop sign-in session.", 400);
      }
      const admin = createAdminClient();
      const sessionRes = await admin
        .from("client_auth_sessions")
        .select("id, client, device_fingerprint, device_name, status, expires_at")
        .eq("id", state.sessionId)
        .maybeSingle();

      if (sessionRes.error || !sessionRes.data) {
        throw new ClientGoogleAuthError("Sign-in session expired or was not found.", 400);
      }
      if (
        sessionRes.data.status !== "PENDING" ||
        new Date(sessionRes.data.expires_at).getTime() <= Date.now()
      ) {
        throw new ClientGoogleAuthError("Sign-in session expired. Please try again from the app.", 400);
      }

      const result = await activateLicenseRecordById({
        licenseId,
        deviceFingerprint: sessionRes.data.device_fingerprint,
        deviceName: sessionRes.data.device_name,
        client: sessionRes.data.client as "MOBILE" | "DESKTOP",
        ipAddress,
        userAgent,
      });

      const updated = await admin
        .from("client_auth_sessions")
        .update({
          status: "COMPLETED",
          grant_payload: result.grant,
          signed_payload: result.signed,
          backup_key_seed: result.backupKeySeed,
          error_message: null,
        })
        .eq("id", sessionRes.data.id)
        .eq("status", "PENDING");

      if (updated.error) {
        throw new ClientGoogleAuthError(`Could not finalize sign-in: ${updated.error.message}`, 500);
      }

      return renderClientAuthResultPage({
        ok: true,
        title: `Welcome, ${customer.companyName}`,
        email: identity.email,
        planName: result.grant.planName,
        message: "Your store license has been synced and activated cleanly.",
      });
    }

    const cookieStore = await cookies();
    const existingDeviceId = cookieStore.get("avsb_device_id")?.value?.trim();
    const browserDeviceId = existingDeviceId || randomUUID().replaceAll("-", "");
    const deviceFingerprint = `web-google-${browserDeviceId}`.padEnd(32, "0");

    const result = await activateLicenseRecordById({
      licenseId,
      deviceFingerprint,
      deviceName: "Web Browser",
      client: "DESKTOP",
      ipAddress,
      userAgent,
    });

    const destination =
      state.next && state.next.startsWith("/") && !state.next.startsWith("//")
        ? state.next
        : "/billing/dashboard";

    const response = NextResponse.redirect(`${origin}${destination}`);
    response.cookies.set("avsb_license", result.signed.token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
      secure: process.env.NODE_ENV === "production",
    });
    if (!existingDeviceId) {
      response.cookies.set("avsb_device_id", browserDeviceId, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365 * 5,
        secure: process.env.NODE_ENV === "production",
      });
    }
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not complete Google sign-in.";
    if (state.mode === "client") {
      await markClientSessionFailed(state.sessionId, message);
      return renderClientAuthResultPage({ ok: false, title: "Sign-In Failed", message });
    }
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
  }
}
