import { NextResponse } from "next/server";
import {
  buildGoogleLoginUrl,
  ClientGoogleAuthError,
  createGoogleAuthState,
  resolveGoogleLoginRedirectUri,
} from "@/lib/client-google-auth";
import { resolveRequestOrigin } from "@/lib/gmail-oauth";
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

function renderClientHtmlError(title: string, message: string, status = 400) {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; display: grid; place-items: center; min-height: 100vh; }
    .card { max-width: 420px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; box-shadow: 0 10px 25px rgba(15,23,42,0.06); text-align: center; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #fee2e2; color: #b91c1c; margin-bottom: 12px; }
    h1 { font-size: 20px; margin: 0 0 10px; }
    p { font-size: 14px; line-height: 1.5; color: #475569; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">Sign-In Error</span>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
  </div>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/billing/dashboard";
  return raw;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = resolveRequestOrigin(request);
  const sessionId = url.searchParams.get("sessionId")?.trim() ?? "";

  if (sessionId) {
    try {
      const admin = createAdminClient();
      const sessionRes = await admin
        .from("client_auth_sessions")
        .select("id, status, expires_at")
        .eq("id", sessionId)
        .maybeSingle();

      if (sessionRes.error || !sessionRes.data) {
        return renderClientHtmlError("Sign-In Session Not Found", "Please go back to the app and tap Continue with Google again.", 404);
      }
      if (sessionRes.data.status !== "PENDING" || new Date(sessionRes.data.expires_at).getTime() <= Date.now()) {
        return renderClientHtmlError("Sign-In Session Expired", "This Google sign-in link expired. Return to the app and start again.", 400);
      }

      const state = createGoogleAuthState({ mode: "client", sessionId });
      const redirectUri = resolveGoogleLoginRedirectUri(request);
      return NextResponse.redirect(buildGoogleLoginUrl({ redirectUri, state }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not start Google sign-in.";
      return renderClientHtmlError("Google Sign-In Unavailable", message, 500);
    }
  }

  try {
    const next = sanitizeNextPath(url.searchParams.get("next"));
    const state = createGoogleAuthState({ mode: "web", next });
    const redirectUri = resolveGoogleLoginRedirectUri(request);
    return NextResponse.redirect(buildGoogleLoginUrl({ redirectUri, state }));
  } catch (error) {
    const message =
      error instanceof ClientGoogleAuthError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Google sign-in is not configured.";
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
  }
}
