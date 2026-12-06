import "server-only";

import { getValidGmailAccessToken, GmailIntegrationError } from "@/lib/gmail-oauth";
import { createAdminClient } from "@/lib/supabase/admin";

export type FoodDeliveryPlatform = "SWIGGY" | "ZOMATO";

export interface GmailDeliveryOrderPreview {
  messageId: string;
  platform: FoodDeliveryPlatform;
  orderId: string | null;
  subject: string;
  from: string;
  receivedAt: string;
  totalAmountInPaise: number | null;
  totalFormatted: string | null;
  snippet: string;
}

interface GmailMessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMessagePart[];
}

interface GmailMessagePayload {
  id: string;
  snippet?: string;
  internalDate?: string;
  payload?: GmailMessagePart & {
    headers?: Array<{ name?: string; value?: string }>;
  };
}

const SEARCH_QUERY =
  "(from:swiggy.in OR from:zomato.com OR swiggy OR zomato) (order OR invoice OR receipt OR delivered OR bill)";

function decodeBase64Url(encoded: string): string {
  const normalized = encoded.replaceAll("-", "+").replaceAll("_", "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#8377;|&rupee;/gi, "₹")
    .replace(/\s+/g, " ")
    .trim();
}

function extractBodyText(part?: GmailMessagePart): string {
  if (!part) return "";
  const plainChunks: string[] = [];
  const htmlChunks: string[] = [];

  function walk(node: GmailMessagePart) {
    if (node.body?.data) {
      const decoded = decodeBase64Url(node.body.data);
      if (node.mimeType === "text/plain") {
        plainChunks.push(decoded);
      } else if (node.mimeType === "text/html") {
        htmlChunks.push(stripHtml(decoded));
      } else if (!node.parts?.length) {
        plainChunks.push(stripHtml(decoded));
      }
    }
    if (node.parts) {
      for (const child of node.parts) walk(child);
    }
  }

  walk(part);
  return (plainChunks.join("\n").trim() || htmlChunks.join("\n").trim()).slice(0, 12_000);
}

function headerValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
): string {
  const target = name.toLowerCase();
  return (
    headers?.find((header) => header.name?.toLowerCase() === target)?.value?.trim() ?? ""
  );
}

function detectPlatform(
  from: string,
  subject: string,
  bodyText: string,
): FoodDeliveryPlatform | null {
  const haystack = `${from}\n${subject}\n${bodyText.slice(0, 1000)}`.toLowerCase();
  const hasSwiggy = haystack.includes("swiggy");
  const hasZomato = haystack.includes("zomato");
  if (hasSwiggy && !hasZomato) return "SWIGGY";
  if (hasZomato && !hasSwiggy) return "ZOMATO";
  if (from.toLowerCase().includes("swiggy")) return "SWIGGY";
  if (from.toLowerCase().includes("zomato")) return "ZOMATO";
  if (hasSwiggy) return "SWIGGY";
  if (hasZomato) return "ZOMATO";
  return null;
}

function extractOrderId(subject: string, bodyText: string): string | null {
  const combined = `${subject}\n${bodyText}`;
  const patterns = [
    /order\s*(?:id|no|number|#)?\s*[:#-]?\s*#?([A-Z0-9-]{6,24})/i,
    /#(\d{8,18})/,
  ];
  for (const pattern of patterns) {
    const match = combined.match(pattern);
    if (match?.[1]) {
      const candidate = match[1].trim();
      if (/\d/.test(candidate)) return candidate;
    }
  }
  return null;
}

function extractTotalInPaise(subject: string, bodyText: string): number | null {
  const combined = `${subject}\n${bodyText}`;
  const targetedPatterns = [
    /(?:grand\s*total|total\s*paid|order\s*total|bill\s*total|amount\s*paid|net\s*payable|paid\s*amount)\s*[:\-]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:total)\s*[:\-]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i,
  ];
  for (const pattern of targetedPatterns) {
    const match = combined.match(pattern);
    if (match?.[1]) {
      const numeric = Number.parseFloat(match[1].replaceAll(",", ""));
      if (Number.isFinite(numeric) && numeric >= 0 && numeric <= 500_000) {
        return Math.round(numeric * 100);
      }
    }
  }
  return null;
}

function formatInr(paise: number | null): string | null {
  if (paise === null) return null;
  return `₹${(paise / 100).toFixed(2)}`;
}

export async function fetchSwiggyZomatoOrderEmails(
  businessId: string,
  maxResults = 15,
): Promise<{
  email: string;
  syncedAt: string;
  orders: GmailDeliveryOrderPreview[];
}> {
  const { accessToken, email } = await getValidGmailAccessToken(businessId);

  const listParams = new URLSearchParams({
    q: SEARCH_QUERY,
    maxResults: String(Math.min(Math.max(maxResults, 1), 25)),
  });

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${listParams.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    },
  );

  if (!listRes.ok) {
    const errPayload = (await listRes.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new GmailIntegrationError(
      errPayload?.error?.message || "Unable to read messages from Gmail.",
      listRes.status === 401 ? 401 : 502,
    );
  }

  const listJson = (await listRes.json()) as {
    messages?: Array<{ id: string }>;
  };

  const messageRefs = listJson.messages ?? [];
  const details = await Promise.all(
    messageRefs.map(async (ref) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        },
      );
      if (!msgRes.ok) return null;
      return (await msgRes.json().catch(() => null)) as GmailMessagePayload | null;
    }),
  );

  const orders: GmailDeliveryOrderPreview[] = [];
  for (const message of details) {
    if (!message) continue;
    const headers = message.payload?.headers;
    const subject = headerValue(headers, "Subject") || "(No subject)";
    const from = headerValue(headers, "From");
    const dateHeader = headerValue(headers, "Date");
    const bodyText = extractBodyText(message.payload);
    const platform = detectPlatform(from, subject, bodyText);
    if (!platform) continue;

    const receivedAt = message.internalDate
      ? new Date(Number(message.internalDate)).toISOString()
      : dateHeader
        ? new Date(dateHeader).toISOString()
        : new Date().toISOString();

    const totalAmountInPaise = extractTotalInPaise(
      subject,
      `${message.snippet ?? ""}\n${bodyText}`,
    );

    orders.push({
      messageId: message.id,
      platform,
      orderId: extractOrderId(subject, `${message.snippet ?? ""}\n${bodyText}`),
      subject,
      from,
      receivedAt,
      totalAmountInPaise,
      totalFormatted: formatInr(totalAmountInPaise),
      snippet: (message.snippet ?? "").trim(),
    });
  }

  const syncedAt = new Date().toISOString();
  const supabase = createAdminClient();
  await supabase
    .from("billing_gmail_connections")
    .update({ last_synced_at: syncedAt, last_error: "", status: "CONNECTED" })
    .eq("business_id", businessId);

  return { email, syncedAt, orders };
}
