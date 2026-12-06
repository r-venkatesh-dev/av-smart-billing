import { NextResponse } from "next/server";
import {
  completeGoogleGmailCallback,
  GmailIntegrationError,
  resolveGmailRedirectUri,
  resolveRequestOrigin,
  verifyGmailOAuthState,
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

function renderMobileResultPage(input: {
  ok: boolean;
  title: string;
  message: string;
  email?: string;
}) {
  const badgeBg = input.ok ? "#dcfce7" : "#fee2e2";
  const badgeColor = input.ok ? "#15803d" : "#b91c1c";
  const badgeText = input.ok ? "Gmail Connected" : "Connection Not Completed";
  const emailBlock = input.email
    ? `<div class="email-pill">${escapeHtml(input.email)}</div>`
    : "";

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
    .email-pill { display: inline-block; padding: 8px 14px; border-radius: 10px; background: #e6f4f2; color: #004d40; font-weight: 700; font-size: 14px; margin-bottom: 16px; word-break: break-all; }
    .hint { font-size: 12px; color: #64748b; background: #f1f5f9; border-radius: 10px; padding: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">${badgeText}</span>
    <h1>${escapeHtml(input.title)}</h1>
    ${emailBlock}
    <p>${escapeHtml(input.message)}</p>
    <div class="hint">Switch back to the <strong>AV Smartbilling</strong> mobile app. Your Gmail status will update automatically.</div>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: input.ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = resolveRequestOrigin(request);
  const stateParam = url.searchParams.get("state")?.trim() ?? "";
  const code = url.searchParams.get("code")?.trim() ?? "";
  const googleError = url.searchParams.get("error")?.trim() ?? "";

  let statePayload: ReturnType<typeof verifyGmailOAuthState> | null = null;
  try {
    if (!stateParam) {
      throw new GmailIntegrationError("Missing OAuth state parameter.", 400);
    }
    statePayload = verifyGmailOAuthState(stateParam);
  } catch (error) {
    const message =
      error instanceof GmailIntegrationError
        ? error.message
        : "Invalid Gmail sign-in callback.";
    return renderMobileResultPage({
      ok: false,
      title: "Gmail Sign-In Expired",
      message,
    });
  }

  const redirectWeb = (params: Record<string, string>) => {
    const target = new URL("/billing/settings", origin);
    for (const [key, value] of Object.entries(params)) {
      target.searchParams.set(key, value);
    }
    return NextResponse.redirect(target);
  };

  if (googleError) {
    const msg =
      googleError === "access_denied"
        ? "Gmail sign-in was cancelled before granting permission."
        : `Google sign-in returned an error: ${googleError}`;
    if (statePayload.source === "web") {
      return redirectWeb({ gmail_error: msg });
    }
    return renderMobileResultPage({
      ok: false,
      title: "Gmail Not Connected",
      message: msg,
    });
  }

  if (!code) {
    const msg = "Google did not return an authorization code.";
    if (statePayload.source === "web") {
      return redirectWeb({ gmail_error: msg });
    }
    return renderMobileResultPage({
      ok: false,
      title: "Gmail Not Connected",
      message: msg,
    });
  }

  try {
    const result = await completeGoogleGmailCallback({
      code,
      redirectUri: resolveGmailRedirectUri(request),
      businessId: statePayload.businessId,
      source: statePayload.source,
    });

    if (statePayload.source === "web") {
      return redirectWeb({ gmail: "connected" });
    }
    return renderMobileResultPage({
      ok: true,
      title: "Gmail Account Linked",
      email: result.email,
      message:
        "Your Gmail account is now connected to AV Smartbilling for syncing Swiggy and Zomato order emails.",
    });
  } catch (error) {
    const msg =
      error instanceof GmailIntegrationError
        ? error.message
        : "Failed to complete Gmail sign-in.";
    if (statePayload.source === "web") {
      return redirectWeb({ gmail_error: msg });
    }
    return renderMobileResultPage({
      ok: false,
      title: "Could Not Link Gmail",
      message: msg,
    });
  }
}
