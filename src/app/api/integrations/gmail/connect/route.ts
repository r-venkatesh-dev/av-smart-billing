import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing-access";
import { isLicensePaidSyncAllowed } from "@/lib/client-google-auth";
import {
  buildGoogleGmailAuthUrl,
  createGmailOAuthState,
  GmailIntegrationError,
  resolveGmailRedirectUri,
  resolveRequestOrigin,
  resolveWebBusinessForGmail,
  verifyMobileGmailConnectToken,
} from "@/lib/gmail-oauth";

export const runtime = "nodejs";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function mobileHtmlError(title: string, message: string, status = 400) {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; display: grid; place-items: center; min-height: 100vh; }
    .card { max-width: 420px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; box-shadow: 0 10px 25px rgba(15,23,42,0.06); }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #fee2e2; color: #b91c1c; margin-bottom: 12px; }
    h1 { font-size: 20px; margin: 0 0 10px; }
    p { font-size: 14px; line-height: 1.5; color: #475569; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">Gmail Connection Failed</span>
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

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mobileToken = url.searchParams.get("token")?.trim();

  if (mobileToken) {
    try {
      const payload = verifyMobileGmailConnectToken(mobileToken);
      const allowed = await isLicensePaidSyncAllowed(payload.licenseId);
      if (!allowed) {
        throw new GmailIntegrationError(
          "Swiggy & Zomato Gmail Sync is available on paid plans only.",
          403,
        );
      }
      const state = createGmailOAuthState(payload.businessId, "mobile");
      const redirectUri = resolveGmailRedirectUri(request);
      const authUrl = buildGoogleGmailAuthUrl({ redirectUri, state });
      return NextResponse.redirect(authUrl);
    } catch (error) {
      const message =
        error instanceof GmailIntegrationError
          ? error.message
          : "Unable to start Gmail sign-in from mobile app.";
      const status = error instanceof GmailIntegrationError ? error.status : 500;
      return mobileHtmlError("Could not start Gmail sign-in", message, status);
    }
  }

  const origin = resolveRequestOrigin(request);
  try {
    const access = await getBillingAccess();
    if (access && (access.isFreePlan || !access.allowOnlineBilling)) {
      throw new GmailIntegrationError(
        "Swiggy & Zomato Gmail Sync is available on paid plans only. Upgrade to unlock.",
        403,
      );
    }
    const { businessId } = await resolveWebBusinessForGmail();
    const state = createGmailOAuthState(businessId, "web");
    const redirectUri = resolveGmailRedirectUri(request);
    const authUrl = buildGoogleGmailAuthUrl({ redirectUri, state });
    return NextResponse.redirect(authUrl);
  } catch (error) {
    const message =
      error instanceof GmailIntegrationError
        ? error.message
        : "Unable to start Gmail sign-in.";
    const target = new URL("/billing/settings", origin);
    target.searchParams.set("gmail_error", message);
    return NextResponse.redirect(target);
  }
}
