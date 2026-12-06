import "server-only";

import {
  getGmailConnectionStatus,
  getValidGmailAccessToken,
  GmailIntegrationError,
} from "@/lib/gmail-oauth";
import { createAdminClient } from "@/lib/supabase/admin";

export type FoodDeliveryPlatform = "SWIGGY" | "ZOMATO";

export interface ParsedDeliveryOrderItem {
  description: string;
  quantity: number;
  unitPriceInPaise: number;
  lineTotalInPaise: number;
}

export interface GmailDeliveryOrderPreview {
  messageId: string;
  platform: FoodDeliveryPlatform;
  orderId: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  customerName: string;
  restaurantName: string | null;
  subject: string;
  from: string;
  receivedAt: string;
  subtotalInPaise: number;
  taxInPaise: number;
  discountInPaise: number;
  totalAmountInPaise: number | null;
  totalFormatted: string | null;
  items: ParsedDeliveryOrderItem[];
  snippet: string;
  newlyImported: boolean;
}

export interface SyncedDeliveryInvoicePayload {
  id: string;
  invoiceNumber: string;
  externalSource: FoodDeliveryPlatform;
  externalMessageId: string;
  externalOrderId: string | null;
  customerName: string;
  issuedAt: string;
  status: string;
  paymentMethod: string;
  subtotalInPaise: number;
  discountInPaise: number;
  taxInPaise: number;
  totalInPaise: number;
  items: Array<{
    description: string;
    sku: string;
    unit: string;
    quantity: number;
    unitPriceInPaise: number;
    taxableInPaise: number;
    taxInPaise: number;
  }>;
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

function stripHtmlPreserveLines(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#8377;|&rupee;/gi, "₹")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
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
        htmlChunks.push(stripHtmlPreserveLines(decoded));
      } else if (!node.parts?.length) {
        plainChunks.push(stripHtmlPreserveLines(decoded));
      }
    }
    if (node.parts) {
      for (const child of node.parts) walk(child);
    }
  }

  walk(part);
  return (plainChunks.join("\n").trim() || htmlChunks.join("\n").trim()).slice(0, 16_000);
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
  const haystack = `${from}\n${subject}\n${bodyText.slice(0, 1200)}`.toLowerCase();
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

function parseRupeeToPaise(raw: string): number | null {
  const numeric = Number.parseFloat(raw.replaceAll(",", ""));
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 500_000) return null;
  return Math.round(numeric * 100);
}

function extractTargetedAmount(bodyText: string, pattern: RegExp): number | null {
  const match = bodyText.match(pattern);
  if (!match?.[1]) return null;
  return parseRupeeToPaise(match[1]);
}

function extractTotalInPaise(subject: string, bodyText: string): number | null {
  const combined = `${subject}\n${bodyText}`;
  const targetedPatterns = [
    /(?:grand\s*total|total\s*paid|order\s*total|bill\s*total|amount\s*paid|net\s*payable|paid\s*amount)\s*[:\-]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:total)\s*[:\-]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i,
  ];
  for (const pattern of targetedPatterns) {
    const val = extractTargetedAmount(combined, pattern);
    if (val !== null) return val;
  }
  return null;
}

function extractTaxInPaise(bodyText: string): number {
  const match =
    bodyText.match(
      /(?:gst(?:\s*\([^)]+\))?|taxes?\s*(?:&|and)?\s*charges?|total\s*tax)\s*[:\-]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i,
    ) ?? null;
  if (!match?.[1]) return 0;
  return parseRupeeToPaise(match[1]) ?? 0;
}

function extractDiscountInPaise(bodyText: string): number {
  const match =
    bodyText.match(
      /(?:discount|coupon|promo(?:\s*discount)?)\s*[:\-]?\s*-?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i,
    ) ?? null;
  if (!match?.[1]) return 0;
  return parseRupeeToPaise(match[1]) ?? 0;
}

function extractLabeledField(bodyText: string, label: string): string | null {
  const regex = new RegExp(`^\\s*${label}\\s*[:\\-]\\s*(.+)$`, "im");
  const match = bodyText.match(regex);
  const value = match?.[1]?.trim();
  if (!value || value.length < 2 || value.length > 120) return null;
  return value;
}

function extractOrderItems(
  bodyText: string,
  platform: FoodDeliveryPlatform,
  orderId: string | null,
  fallbackTotalInPaise: number,
): ParsedDeliveryOrderItem[] {
  const items: ParsedDeliveryOrderItem[] = [];
  const lines = bodyText.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Pattern 1: "1 x Chicken Biryani - ₹280.00" or "2x Butter Naan ₹120"
    const qtyFirst = line.match(
      /^(\d+(?:\.\d+)?)\s*[x×]\s+(.+?)\s*[-–:]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)$/i,
    );
    if (qtyFirst) {
      const quantity = Number.parseFloat(qtyFirst[1]);
      const description = qtyFirst[2].replace(/[-–:\s]+$/, "").trim();
      const lineTotal = parseRupeeToPaise(qtyFirst[3]);
      if (quantity > 0 && description.length >= 2 && lineTotal !== null) {
        items.push({
          description: description.slice(0, 220),
          quantity,
          unitPriceInPaise: Math.round(lineTotal / quantity),
          lineTotalInPaise: lineTotal,
        });
        continue;
      }
    }

    // Pattern 2: "Chicken Biryani x 1 - ₹280.00"
    const nameFirst = line.match(
      /^(.+?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*[-–:]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)$/i,
    );
    if (nameFirst) {
      const description = nameFirst[1].trim();
      const quantity = Number.parseFloat(nameFirst[2]);
      const lineTotal = parseRupeeToPaise(nameFirst[3]);
      if (
        quantity > 0 &&
        description.length >= 2 &&
        !/^(?:item\s*total|subtotal|grand\s*total|total|gst|tax|discount|packaging)/i.test(
          description,
        ) &&
        lineTotal !== null
      ) {
        items.push({
          description: description.slice(0, 220),
          quantity,
          unitPriceInPaise: Math.round(lineTotal / quantity),
          lineTotalInPaise: lineTotal,
        });
      }
    }
  }

  if (items.length === 0) {
    const label = platform === "SWIGGY" ? "Swiggy" : "Zomato";
    items.push({
      description: orderId ? `${label} Order #${orderId}` : `${label} Delivery Order`,
      quantity: 1,
      unitPriceInPaise: Math.max(0, fallbackTotalInPaise),
      lineTotalInPaise: Math.max(0, fallbackTotalInPaise),
    });
  }

  return items;
}

function buildInvoiceNumber(
  platform: FoodDeliveryPlatform,
  orderId: string | null,
  messageId: string,
): string {
  const prefix = platform === "SWIGGY" ? "SWG" : "ZMT";
  if (orderId) {
    const clean = orderId.replaceAll(/[^A-Z0-9-]/gi, "").toUpperCase().slice(0, 24);
    if (clean) return `${prefix}-${clean}`;
  }
  return `${prefix}-${messageId.slice(0, 10).toUpperCase()}`;
}

function formatInr(paise: number | null): string | null {
  if (paise === null) return null;
  return `₹${(paise / 100).toFixed(2)}`;
}

export async function fetchSwiggyZomatoOrderEmails(
  businessId: string,
  maxResults = 20,
): Promise<{
  email: string;
  syncedAt: string;
  importedCount: number;
  orders: GmailDeliveryOrderPreview[];
  syncedInvoices: SyncedDeliveryInvoicePayload[];
}> {
  const { accessToken, email } = await getValidGmailAccessToken(businessId);
  const supabase = createAdminClient();

  const businessRes = await supabase
    .from("billing_businesses")
    .select("id, created_by, invoice_terms")
    .eq("id", businessId)
    .single();
  if (businessRes.error || !businessRes.data) {
    throw new GmailIntegrationError("Billing workspace not found.", 404);
  }
  const business = businessRes.data;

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
    const rawMessage = errPayload?.error?.message || "Unable to read messages from Gmail.";
    const isInsufficientScope =
      listRes.status === 403 &&
      rawMessage.toLowerCase().includes("insufficient authentication scopes");

    if (isInsufficientScope) {
      const friendly =
        "Gmail read permission is missing. Click 'Switch / Reconnect Gmail' and tick the checkbox on Google's consent screen to allow reading your emails.";
      await supabase
        .from("billing_gmail_connections")
        .update({ status: "ERROR", last_error: friendly })
        .eq("business_id", businessId);
      throw new GmailIntegrationError(friendly, 403);
    }

    throw new GmailIntegrationError(
      rawMessage,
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

  const existingInvoicesRes = await supabase
    .from("billing_invoices")
    .select("id, invoice_number, external_message_id")
    .eq("business_id", businessId)
    .not("external_message_id", "is", null);

  const existingByMessageId = new Map<string, { id: string; invoiceNumber: string }>();
  for (const row of existingInvoicesRes.data ?? []) {
    if (row.external_message_id) {
      existingByMessageId.set(row.external_message_id, {
        id: row.id,
        invoiceNumber: row.invoice_number,
      });
    }
  }

  const orders: GmailDeliveryOrderPreview[] = [];
  const syncedInvoices: SyncedDeliveryInvoicePayload[] = [];
  let importedCount = 0;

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

    const combinedText = `${message.snippet ?? ""}\n${bodyText}`;
    const orderId = extractOrderId(subject, combinedText);
    const totalAmountInPaise = extractTotalInPaise(subject, combinedText);
    const effectiveTotal = totalAmountInPaise ?? 0;
    const rawTax = extractTaxInPaise(combinedText);
    const taxInPaise = effectiveTotal > 0 ? Math.min(rawTax, effectiveTotal) : 0;
    const subtotalInPaise = Math.max(0, effectiveTotal - taxInPaise);
    const discountInPaise = extractDiscountInPaise(combinedText);

    const restaurantName = extractLabeledField(bodyText, "Restaurant");
    const extractedCustomer = extractLabeledField(bodyText, "Customer");
    const platformLabel = platform === "SWIGGY" ? "Swiggy" : "Zomato";
    const customerName = extractedCustomer
      ? `${extractedCustomer} (${platformLabel})`
      : restaurantName
        ? `${platformLabel} · ${restaurantName}`
        : `${platformLabel} Customer`;

    const items = extractOrderItems(bodyText, platform, orderId, subtotalInPaise);
    let existing = existingByMessageId.get(message.id);
    let newlyImported = false;

    if (!existing && effectiveTotal > 0) {
      let candidateNumber = buildInvoiceNumber(platform, orderId, message.id);
      const conflictCheck = await supabase
        .from("billing_invoices")
        .select("id")
        .eq("business_id", businessId)
        .eq("invoice_number", candidateNumber)
        .maybeSingle();
      if (conflictCheck.data) {
        candidateNumber = `${candidateNumber}-${message.id.slice(-4).toUpperCase()}`;
      }

      const insertedInvoice = await supabase
        .from("billing_invoices")
        .insert({
          business_id: businessId,
          customer_id: null,
          customer_name: customerName.slice(0, 180),
          customer_phone: "",
          customer_email: null,
          customer_address: "",
          customer_gstin: null,
          shipping_address: "",
          invoice_number: candidateNumber,
          issued_at: receivedAt,
          status: "PAID",
          subtotal_in_paise: subtotalInPaise,
          discount_in_paise: discountInPaise,
          tax_in_paise: taxInPaise,
          notes: `Auto-synced from Gmail (${platformLabel}${orderId ? ` · Order #${orderId}` : ""})`,
          terms: business.invoice_terms ?? "",
          sale_mode: "INVOICE",
          tax_type: "INTRA_STATE",
          created_by: business.created_by,
          external_source: platform,
          external_message_id: message.id,
          external_order_id: orderId,
        })
        .select("id, invoice_number")
        .single();

      if (!insertedInvoice.error && insertedInvoice.data) {
        const invoiceId = insertedInvoice.data.id;
        existing = {
          id: invoiceId,
          invoiceNumber: insertedInvoice.data.invoice_number,
        };
        existingByMessageId.set(message.id, existing);
        newlyImported = true;
        importedCount++;

        await supabase.from("billing_invoice_items").insert(
          items.map((item) => ({
            invoice_id: invoiceId,
            product_id: null,
            description: item.description,
            sku: platform,
            hsn_sac: "",
            unit: "item",
            quantity: item.quantity,
            unit_price_in_paise: item.unitPriceInPaise,
            tax_rate_basis_points: 0,
            discount_in_paise: 0,
            taxable_in_paise: item.lineTotalInPaise,
            cgst_in_paise: 0,
            sgst_in_paise: 0,
            igst_in_paise: 0,
            line_subtotal_in_paise: item.lineTotalInPaise,
            line_tax_in_paise: 0,
          })),
        );

        await supabase.from("billing_payments").insert({
          business_id: businessId,
          invoice_id: invoiceId,
          amount_in_paise: effectiveTotal,
          method: "OTHER",
          reference: orderId ? `${platformLabel} #${orderId}` : platformLabel,
          paid_at: receivedAt,
          notes: `Auto-recorded from Gmail ${platformLabel} order`,
          created_by: business.created_by,
        });
      }
    }

    orders.push({
      messageId: message.id,
      platform,
      orderId,
      invoiceId: existing?.id ?? null,
      invoiceNumber: existing?.invoiceNumber ?? null,
      customerName,
      restaurantName,
      subject,
      from,
      receivedAt,
      subtotalInPaise,
      taxInPaise,
      discountInPaise,
      totalAmountInPaise,
      totalFormatted: formatInr(totalAmountInPaise),
      items,
      snippet: (message.snippet ?? "").trim(),
      newlyImported,
    });

    if (existing && effectiveTotal > 0) {
      syncedInvoices.push({
        id: existing.id,
        invoiceNumber: existing.invoiceNumber,
        externalSource: platform,
        externalMessageId: message.id,
        externalOrderId: orderId,
        customerName,
        issuedAt: receivedAt,
        status: "PAID",
        paymentMethod: "OTHER",
        subtotalInPaise,
        discountInPaise,
        taxInPaise,
        totalInPaise: effectiveTotal,
        items: items.map((item) => ({
          description: item.description,
          sku: platform,
          unit: "item",
          quantity: item.quantity,
          unitPriceInPaise: item.unitPriceInPaise,
          taxableInPaise: item.lineTotalInPaise,
          taxInPaise: 0,
        })),
      });
    }
  }

  const syncedAt = new Date().toISOString();
  await supabase
    .from("billing_gmail_connections")
    .update({ last_synced_at: syncedAt, last_error: "", status: "CONNECTED" })
    .eq("business_id", businessId);

  return { email, syncedAt, importedCount, orders, syncedInvoices };
}

/**
 * Lightweight background sync helper for Dashboard, Invoices, and Reports.
 * Syncs automatically if Gmail is connected and the last sync was > 2 minutes ago.
 */
export async function syncGmailOrdersIfDue(
  businessId: string,
  minIntervalMs = 120_000,
): Promise<void> {
  try {
    const status = await getGmailConnectionStatus(businessId);
    if (!status.connected) return;
    const lastSyncMs = status.lastSyncedAt
      ? new Date(status.lastSyncedAt).getTime()
      : 0;
    if (Date.now() - lastSyncMs < minIntervalMs) return;
    await fetchSwiggyZomatoOrderEmails(businessId, 20);
  } catch {
    // Background auto-sync must never break Dashboard, Invoices, or Reports rendering.
  }
}
