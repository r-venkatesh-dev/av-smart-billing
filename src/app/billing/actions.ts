"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getBillingBusiness } from "@/data/billing";
import { requireAdminRole } from "@/lib/auth/authorization";
import { createBillingDataClient, requireBillingAccess } from "@/lib/billing-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { billingBusinessSchema, billingCustomerSchema, billingHeldBillSchema, billingInvoiceSchema, billingPaymentSchema, billingPosSchema, billingProductSchema, billingStockAdjustmentSchema } from "@/lib/validation/billing";
import { percentToBasisPoints, rupeesToPaise } from "@/lib/money";

export interface BillingFormState { message?: string; success?: boolean; errors?: Record<string, string[]> }

function fields(formData: FormData, names: string[]) {
  return Object.fromEntries(names.map((name) => [name, formData.get(name)]));
}

export async function createBillingBusiness(_state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  const profile = await requireAdminRole(["OWNER", "ADMIN"]);
  const parsed = billingBusinessSchema.safeParse(fields(formData, ["companyName", "contactPerson", "email", "phone", "address", "gstin", "currencyCode", "invoicePrefix", "lowStockThreshold", "stateCode", "invoiceTerms", "invoiceFooter", "thermalPaperWidth"]));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("billing_businesses").insert({ created_by: profile.id, company_name: parsed.data.companyName, contact_person: parsed.data.contactPerson, email: parsed.data.email || null, phone: parsed.data.phone, address: parsed.data.address, gstin: parsed.data.gstin || null, currency_code: parsed.data.currencyCode, invoice_prefix: parsed.data.invoicePrefix, low_stock_threshold: parsed.data.lowStockThreshold, state_code: parsed.data.stateCode, invoice_terms: parsed.data.invoiceTerms, invoice_footer: parsed.data.invoiceFooter, thermal_paper_width: parsed.data.thermalPaperWidth });
  if (error) return { message: error.message };
  redirect("/billing/dashboard");
}

export async function updateBillingBusiness(_state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  await requireBillingAccess(["OWNER", "ADMIN"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  const parsed = billingBusinessSchema.safeParse(fields(formData, ["companyName", "contactPerson", "email", "phone", "address", "gstin", "currencyCode", "invoicePrefix", "lowStockThreshold", "stateCode", "invoiceTerms", "invoiceFooter", "thermalPaperWidth"]));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const supabase = await createBillingDataClient();
  const { error } = await supabase.from("billing_businesses").update({ company_name: parsed.data.companyName, contact_person: parsed.data.contactPerson, email: parsed.data.email || null, phone: parsed.data.phone, address: parsed.data.address, gstin: parsed.data.gstin || null, currency_code: parsed.data.currencyCode, invoice_prefix: parsed.data.invoicePrefix, low_stock_threshold: parsed.data.lowStockThreshold, state_code: parsed.data.stateCode, invoice_terms: parsed.data.invoiceTerms, invoice_footer: parsed.data.invoiceFooter, thermal_paper_width: parsed.data.thermalPaperWidth }).eq("id", business.id);
  if (error) return { message: error.message };
  redirect("/billing/settings?saved=1");
}

export async function updateBillingPaymentQr(_state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  await requireBillingAccess(["OWNER", "ADMIN"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  const file = formData.get("paymentQr");
  if (!(file instanceof File) || file.size === 0) return { message: "Choose a QR code image to upload." };
  if (!new Set(["image/png", "image/jpeg", "image/webp"]).has(file.type)) return { message: "Upload a PNG, JPG or WebP image." };
  if (file.size > 1024 * 1024) return { message: "The QR code image must be 1 MB or smaller." };

  const supabase = await createBillingDataClient();
  const paymentQrPath = `${business.id}/payment-qr`;
  const uploaded = await supabase.storage.from("billing-payment-qrs").upload(paymentQrPath, new Uint8Array(await file.arrayBuffer()), { contentType: file.type, cacheControl: "0", upsert: true });
  if (uploaded.error) return { message: uploaded.error.message };
  const updated = await supabase.from("billing_businesses").update({ payment_qr_path: paymentQrPath }).eq("id", business.id);
  if (updated.error) return { message: updated.error.message };
  revalidatePath("/billing/settings");
  revalidatePath("/billing/pos");
  revalidatePath("/billing/payments/new");
  return { message: "Shop payment QR code saved.", success: true };
}

export async function removeBillingPaymentQr(_state: BillingFormState, _formData: FormData): Promise<BillingFormState> {
  void _state;
  void _formData;
  await requireBillingAccess(["OWNER", "ADMIN"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  const supabase = await createBillingDataClient();
  if (business.paymentQrPath) {
    const removed = await supabase.storage.from("billing-payment-qrs").remove([business.paymentQrPath]);
    if (removed.error) return { message: removed.error.message };
  }
  const updated = await supabase.from("billing_businesses").update({ payment_qr_path: "" }).eq("id", business.id);
  if (updated.error) return { message: updated.error.message };
  revalidatePath("/billing/settings");
  revalidatePath("/billing/pos");
  revalidatePath("/billing/payments/new");
  return { message: "Shop payment QR code removed.", success: true };
}

export async function createBillingCustomer(_state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  const parsed = billingCustomerSchema.safeParse(fields(formData, ["name", "email", "phone", "address", "gstin"]));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const supabase = await createBillingDataClient();
  const { error } = await supabase.from("billing_customers").insert({ business_id: business.id, name: parsed.data.name, email: parsed.data.email || null, phone: parsed.data.phone, address: parsed.data.address, gstin: parsed.data.gstin || null });
  if (error) return { message: error.message };
  redirect("/billing/customers");
}

export async function createBillingProduct(_state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  const access = await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  const parsed = billingProductSchema.safeParse(fields(formData, ["name", "sku", "barcode", "category", "hsnSac", "description", "unit", "purchasePriceInRupees", "priceInRupees", "taxRatePercent", "stockQuantity", "lowStockThreshold", "status"]));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const supabase = await createBillingDataClient();
  if (access.maxProducts !== null) {
    const { count, error: countErr } = await supabase
      .from("billing_products")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id);
    if (countErr) return { message: countErr.message };
    if ((count ?? 0) >= access.maxProducts) {
      return {
        message: `Free Starter plan allows up to ${access.maxProducts} products. Upgrade to a paid plan to add more products.`,
      };
    }
  }
  const { data: product, error } = await supabase.from("billing_products").insert({ business_id: business.id, name: parsed.data.name, sku: parsed.data.sku, barcode: parsed.data.barcode || null, category: parsed.data.category, hsn_sac: parsed.data.hsnSac, description: parsed.data.description, unit: parsed.data.unit, purchase_price_in_paise: rupeesToPaise(parsed.data.purchasePriceInRupees), price_in_paise: rupeesToPaise(parsed.data.priceInRupees), tax_rate_basis_points: percentToBasisPoints(parsed.data.taxRatePercent), stock_quantity: parsed.data.stockQuantity, low_stock_threshold: parsed.data.lowStockThreshold, status: parsed.data.status }).select("id").single();
  if (error) return { message: error.message };
  if (parsed.data.stockQuantity > 0) {
    const movement = await supabase.from("billing_stock_movements").insert({ business_id: business.id, product_id: product.id, movement_type: "OPENING", quantity_change: parsed.data.stockQuantity, quantity_after: parsed.data.stockQuantity, reference_type: "PRODUCT", reference_id: product.id, notes: "Opening stock", created_by: (await requireBillingAccess()).actorId });
    if (movement.error) return { message: `Product created, but its opening stock history failed: ${movement.error.message}` };
  }
  redirect("/billing/products");
}

export async function updateBillingProduct(id: string, _state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  const parsed = billingProductSchema.safeParse(fields(formData, ["name", "sku", "barcode", "category", "hsnSac", "description", "unit", "purchasePriceInRupees", "priceInRupees", "taxRatePercent", "stockQuantity", "lowStockThreshold", "status"]));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const supabase = await createBillingDataClient();
  const previous = await supabase.from("billing_products").select("stock_quantity").eq("id", id).eq("business_id", business.id).single();
  if (previous.error) return { message: previous.error.message };
  const { error } = await supabase.from("billing_products").update({ name: parsed.data.name, sku: parsed.data.sku, barcode: parsed.data.barcode || null, category: parsed.data.category, hsn_sac: parsed.data.hsnSac, description: parsed.data.description, unit: parsed.data.unit, purchase_price_in_paise: rupeesToPaise(parsed.data.purchasePriceInRupees), price_in_paise: rupeesToPaise(parsed.data.priceInRupees), tax_rate_basis_points: percentToBasisPoints(parsed.data.taxRatePercent), stock_quantity: parsed.data.stockQuantity, low_stock_threshold: parsed.data.lowStockThreshold, status: parsed.data.status }).eq("id", id).eq("business_id", business.id);
  if (error) return { message: error.message };
  const stockChange = parsed.data.stockQuantity - Number(previous.data.stock_quantity);
  if (stockChange !== 0) {
    const access = await requireBillingAccess();
    const movement = await supabase.from("billing_stock_movements").insert({ business_id: business.id, product_id: id, movement_type: "ADJUSTMENT", quantity_change: stockChange, quantity_after: parsed.data.stockQuantity, reference_type: "PRODUCT", reference_id: id, notes: "Stock changed from product editor", created_by: access.actorId });
    if (movement.error) return { message: `Product updated, but stock history failed: ${movement.error.message}` };
  }
  redirect("/billing/products");
}

export interface DeleteProductResult {
  ok: boolean;
  mode?: "deleted" | "archived";
  message: string;
}

export async function deleteBillingProduct(id: string): Promise<DeleteProductResult> {
  await requireBillingAccess(["OWNER", "ADMIN"]);
  const business = await getBillingBusiness();
  if (!business) return { ok: false, message: "Billing workspace not found." };
  const supabase = await createBillingDataClient();
  const product = await supabase.from("billing_products").select("id, name").eq("id", id).eq("business_id", business.id).maybeSingle();
  if (product.error) return { ok: false, message: product.error.message };
  if (!product.data) return { ok: false, message: "Product not found." };

  const removed = await supabase.rpc("delete_billing_product", { p_business_id: business.id, p_product_id: id });
  if (removed.error) return { ok: false, message: removed.error.message };
  const mode = removed.data === "deleted" ? "deleted" : "archived";
  revalidatePath("/billing/products");
  revalidatePath("/billing/invoices/new");
  return { ok: true, mode, message: mode === "deleted" ? `${product.data.name} was permanently deleted.` : `${product.data.name} was removed from the catalogue. Historical invoices remain intact.` };
}

export async function createBillingInvoice(_state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  const parsed = billingInvoiceSchema.safeParse(fields(formData, ["customerId", "walkInName", "walkInPhone", "productId", "quantity", "dueAt", "notes"]));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const supabase = await createBillingDataClient();
  const dueAt = parsed.data.dueAt ? new Date(`${parsed.data.dueAt}T23:59:59`).toISOString() : null;
  const walkIn = parsed.data.customerId === "WALK_IN";
  const { data: invoiceId, error } = await supabase.rpc("create_billing_invoice", { p_business_id: business.id, p_customer_id: walkIn ? null : parsed.data.customerId, p_product_id: parsed.data.productId, p_quantity: parsed.data.quantity, p_due_at: dueAt, p_notes: parsed.data.notes, p_walk_in_name: walkIn ? parsed.data.walkInName : null, p_walk_in_phone: walkIn ? parsed.data.walkInPhone : null });
  if (error) return { message: error.message };
  redirect(`/billing/invoices/${invoiceId}`);
}

export async function createBillingPayment(_state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  const parsed = billingPaymentSchema.safeParse(fields(formData, ["invoiceId", "amountInRupees", "method", "reference", "notes"]));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  if (parsed.data.method === "UPI" && !business.paymentQrPath) return { message: "Upload the shop QR code in Business Settings or choose another payment method." };
  const supabase = await createBillingDataClient();
  const { error } = await supabase.rpc("record_billing_payment", { p_business_id: business.id, p_invoice_id: parsed.data.invoiceId, p_amount_in_paise: rupeesToPaise(parsed.data.amountInRupees), p_method: parsed.data.method, p_reference: parsed.data.reference || null, p_notes: parsed.data.notes });
  if (error) return { message: error.message };
  redirect(`/billing/invoices/${parsed.data.invoiceId}`);
}

export interface HeldBillSummary {
  id: string;
  label: string;
  createdAt: string;
  itemCount: number;
}

export interface HeldBillActionResult {
  ok: boolean;
  message: string;
  bill?: HeldBillSummary;
  items?: { productId: string; quantity: number; discountPercent: number }[];
}

export async function holdBillingPosBill(payload: unknown): Promise<HeldBillActionResult> {
  const access = await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { ok: false, message: "Create a billing workspace first." };
  const parsed = billingHeldBillSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Add products before holding this bill." };
  const supabase = await createBillingDataClient();
  const productIds = [...new Set(parsed.data.items.map((item) => item.productId))];
  if (productIds.length !== parsed.data.items.length) return { ok: false, message: "A held bill cannot contain duplicate product lines." };
  const products = await supabase.from("billing_products").select("id").eq("business_id", business.id).eq("status", "ACTIVE").in("id", productIds);
  if (products.error) return { ok: false, message: products.error.message };
  if ((products.data ?? []).length !== productIds.length) return { ok: false, message: "One or more products are no longer available." };
  const now = new Date();
  const time = new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(now);
  const created = await supabase.from("billing_held_bills").insert({ business_id: business.id, label: `Held bill ${time}`, created_by: access.actorId }).select("id, label, created_at").single();
  if (created.error) return { ok: false, message: created.error.message };
  const items = parsed.data.items.map((item) => ({ held_bill_id: created.data.id, product_id: item.productId, quantity: item.quantity, discount_percent: item.discountPercent }));
  const inserted = await supabase.from("billing_held_bill_items").insert(items);
  if (inserted.error) {
    await supabase.from("billing_held_bills").delete().eq("id", created.data.id).eq("business_id", business.id);
    return { ok: false, message: inserted.error.message };
  }
  return { ok: true, message: "Bill held successfully.", bill: { id: created.data.id, label: created.data.label, createdAt: created.data.created_at, itemCount: items.length } };
}

export async function takeBillingPosBill(id: string): Promise<HeldBillActionResult> {
  await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { ok: false, message: "Create a billing workspace first." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return { ok: false, message: "Held bill is invalid." };
  const supabase = await createBillingDataClient();
  const held = await supabase.from("billing_held_bills").select("id").eq("id", id).eq("business_id", business.id).maybeSingle();
  if (held.error || !held.data) return { ok: false, message: held.error?.message ?? "Held bill was not found." };
  const rows = await supabase.from("billing_held_bill_items").select("product_id, quantity, discount_percent, billing_products(status, stock_quantity)").eq("held_bill_id", id);
  if (rows.error) return { ok: false, message: rows.error.message };
  const items = (rows.data ?? []).flatMap((row) => {
    const product = Array.isArray(row.billing_products) ? row.billing_products[0] : row.billing_products;
    if (!product || product.status !== "ACTIVE" || Number(product.stock_quantity) <= 0) return [];
    return [{ productId: row.product_id, quantity: Math.min(Number(row.quantity), Number(product.stock_quantity)), discountPercent: Number(row.discount_percent) }];
  }).filter((item) => item.quantity > 0);
  const removed = await supabase.from("billing_held_bills").delete().eq("id", id).eq("business_id", business.id);
  if (removed.error) return { ok: false, message: removed.error.message };
  return { ok: true, message: items.length ? "Held bill resumed." : "The held products are no longer active or in stock.", items };
}

export async function deleteBillingPosBill(id: string): Promise<HeldBillActionResult> {
  await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { ok: false, message: "Create a billing workspace first." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return { ok: false, message: "Held bill is invalid." };
  const supabase = await createBillingDataClient();
  const removed = await supabase.from("billing_held_bills").delete().eq("id", id).eq("business_id", business.id);
  if (removed.error) return { ok: false, message: removed.error.message };
  return { ok: true, message: "Held bill deleted." };
}

export async function createBillingPosSale(_state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  let payload: unknown;
  try { payload = JSON.parse(String(formData.get("payload") ?? "")); }
  catch { return { message: "The POS cart payload is invalid." }; }
  const parsed = billingPosSchema.safeParse(payload);
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Review the POS sale details." };
  if (parsed.data.paymentMethod === "UPI" && !business.paymentQrPath) return { message: "Upload the shop QR code in Business Settings or choose another payment method." };
  const supabase = await createBillingDataClient();
  const { data, error } = await supabase.rpc("create_billing_pos_sale", {
    p_business_id: business.id,
    p_customer_id: parsed.data.customerId,
    p_walk_in_name: parsed.data.walkInName,
    p_walk_in_phone: parsed.data.walkInPhone,
    p_items: parsed.data.items,
    p_payment_method: parsed.data.paymentMethod,
    p_amount_received_in_paise: rupeesToPaise(parsed.data.amountReceivedInRupees),
    p_reference: parsed.data.reference || null,
    p_tax_type: parsed.data.taxType,
  });
  if (error) return { message: error.message };
  const result = data as { invoiceId?: string } | null;
  if (!result?.invoiceId) return { message: "The sale completed without returning an invoice reference." };
  redirect(`/billing/invoices/${result.invoiceId}${formData.get("print") === "1" ? "?print=1" : ""}`);
}

export async function adjustBillingStock(_state: BillingFormState, formData: FormData): Promise<BillingFormState> {
  await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { message: "Create a billing workspace first." };
  const parsed = billingStockAdjustmentSchema.safeParse(fields(formData, ["productId", "movementType", "quantity", "reference", "notes"]));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const supabase = await createBillingDataClient();
  const { error } = await supabase.rpc("adjust_billing_stock", { p_business_id: business.id, p_product_id: parsed.data.productId, p_movement_type: parsed.data.movementType, p_quantity: parsed.data.quantity, p_reference: parsed.data.reference || null, p_notes: parsed.data.notes });
  if (error) return { message: error.message };
  revalidatePath("/billing/inventory");
  revalidatePath("/billing/products");
  return { message: "Stock movement recorded." };
}

export interface BulkProductImportRow {
  name: string;
  price: number;
  stockQuantity: number;
  unit?: string;
  sku?: string;
  barcode?: string;
  taxRate?: number;
  discount?: number;
  category?: string;
}

export interface BulkCustomerImportRow {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  gstin?: string;
}

export interface BulkImportResult {
  ok: boolean;
  added: number;
  updated: number;
  errors: string[];
}

export async function bulkImportBillingProducts(rows: BulkProductImportRow[]): Promise<BulkImportResult> {
  const access = await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { ok: false, added: 0, updated: 0, errors: ["No billing workspace found."] };
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, added: 0, updated: 0, errors: ["No rows provided for import."] };
  }

  const supabase = await createBillingDataClient();
  const { data: existingProducts, error: fetchErr } = await supabase
    .from("billing_products")
    .select("id, name, sku, barcode, stock_quantity")
    .eq("business_id", business.id);

  if (fetchErr) return { ok: false, added: 0, updated: 0, errors: [fetchErr.message] };

  let added = 0;
  let updated = 0;
  let currentProductCount = existingProducts?.length ?? 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const name = (row.name ?? "").trim();
    if (!name) {
      errors.push(`Row ${i + 1}: Product name is required.`);
      continue;
    }
    const priceInPaise = Math.round((Number(row.price) || 0) * 100);
    const stockQty = Math.max(0, Number(row.stockQuantity) || 0);
    const unit = (row.unit ?? "").trim() || "pcs";
    const sku = (row.sku ?? "").trim();
    const barcode = (row.barcode ?? "").trim() || null;
    const taxRateBasisPoints = Math.round((Number(row.taxRate) || 0) * 100);
    const category = (row.category ?? "").trim() || "General";

    // Match duplicate: by SKU if present, or barcode if present, or exact name (case-insensitive)
    const match = existingProducts?.find((p) => {
      if (sku && p.sku && p.sku.toLowerCase() === sku.toLowerCase()) return true;
      if (barcode && p.barcode && p.barcode.toLowerCase() === barcode.toLowerCase()) return true;
      return p.name.toLowerCase() === name.toLowerCase();
    });

    if (match) {
      const { error: updateErr } = await supabase
        .from("billing_products")
        .update({
          price_in_paise: priceInPaise,
          stock_quantity: stockQty,
          unit,
          tax_rate_basis_points: taxRateBasisPoints,
          ...(barcode ? { barcode } : {}),
          status: "ACTIVE",
        })
        .eq("id", match.id)
        .eq("business_id", business.id);

      if (updateErr) {
        errors.push(`Row ${i + 1} (${name}): ${updateErr.message}`);
      } else {
        const qtyDiff = stockQty - Number(match.stock_quantity);
        if (qtyDiff !== 0) {
          await supabase.from("billing_stock_movements").insert({
            business_id: business.id,
            product_id: match.id,
            movement_type: "ADJUSTMENT",
            quantity_change: qtyDiff,
            quantity_after: stockQty,
            reference_type: "PRODUCT",
            reference_id: match.id,
            notes: "Excel bulk import update",
            created_by: access.actorId,
          });
        }
        match.stock_quantity = stockQty;
        updated++;
      }
    } else {
      if (access.maxProducts !== null && currentProductCount >= access.maxProducts) {
        errors.push(`Row ${i + 1} (${name}): Free Starter plan allows up to ${access.maxProducts} products. Upgrade to add more.`);
        continue;
      }
      const generatedSku = sku || `SKU-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
      const { data: newProd, error: insertErr } = await supabase
        .from("billing_products")
        .insert({
          business_id: business.id,
          name,
          sku: generatedSku,
          barcode,
          category,
          hsn_sac: "",
          description: "",
          unit,
          purchase_price_in_paise: 0,
          price_in_paise: priceInPaise,
          tax_rate_basis_points: taxRateBasisPoints,
          stock_quantity: stockQty,
          low_stock_threshold: business.lowStockThreshold,
          status: "ACTIVE",
        })
        .select("id, name, sku, barcode, stock_quantity")
        .single();

      if (insertErr) {
        errors.push(`Row ${i + 1} (${name}): ${insertErr.message}`);
      } else {
        if (stockQty > 0) {
          await supabase.from("billing_stock_movements").insert({
            business_id: business.id,
            product_id: newProd.id,
            movement_type: "OPENING",
            quantity_change: stockQty,
            quantity_after: stockQty,
            reference_type: "PRODUCT",
            reference_id: newProd.id,
            notes: "Excel bulk import opening stock",
            created_by: access.actorId,
          });
        }
        existingProducts?.push(newProd);
        currentProductCount++;
        added++;
      }
    }
  }

  revalidatePath("/billing/products");
  revalidatePath("/billing/inventory");
  revalidatePath("/billing/pos");
  return { ok: true, added, updated, errors };
}

export async function bulkImportBillingCustomers(rows: BulkCustomerImportRow[]): Promise<BulkImportResult> {
  await requireBillingAccess(["OWNER", "ADMIN", "SUPPORT"]);
  const business = await getBillingBusiness();
  if (!business) return { ok: false, added: 0, updated: 0, errors: ["No billing workspace found."] };
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, added: 0, updated: 0, errors: ["No rows provided for import."] };
  }

  const supabase = await createBillingDataClient();
  const { data: existingCustomers, error: fetchErr } = await supabase
    .from("billing_customers")
    .select("id, name, phone, gstin")
    .eq("business_id", business.id);

  if (fetchErr) return { ok: false, added: 0, updated: 0, errors: [fetchErr.message] };

  let added = 0;
  let updated = 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const name = (row.name ?? "").trim();
    if (!name) {
      errors.push(`Row ${i + 1}: Customer name is required.`);
      continue;
    }
    const phone = (row.phone ?? "").trim();
    const email = (row.email ?? "").trim() || null;
    const address = (row.address ?? "").trim();
    const gstin = (row.gstin ?? "").trim() || null;

    // Match duplicate: by phone if provided, or exact name (case-insensitive)
    const match = existingCustomers?.find((c) => {
      if (phone && c.phone && c.phone === phone) return true;
      return c.name.toLowerCase() === name.toLowerCase();
    });

    if (match) {
      const { error: updateErr } = await supabase
        .from("billing_customers")
        .update({
          name,
          phone: phone || match.phone,
          ...(email ? { email } : {}),
          ...(address ? { address } : {}),
          ...(gstin ? { gstin } : {}),
          status: "ACTIVE",
        })
        .eq("id", match.id)
        .eq("business_id", business.id);

      if (updateErr) {
        errors.push(`Row ${i + 1} (${name}): ${updateErr.message}`);
      } else {
        updated++;
      }
    } else {
      const { data: newCust, error: insertErr } = await supabase
        .from("billing_customers")
        .insert({
          business_id: business.id,
          name,
          phone,
          email,
          address,
          gstin,
          status: "ACTIVE",
        })
        .select("id, name, phone, gstin")
        .single();

      if (insertErr) {
        errors.push(`Row ${i + 1} (${name}): ${insertErr.message}`);
      } else {
        existingCustomers?.push(newCust);
        added++;
      }
    }
  }

  revalidatePath("/billing/customers");
  revalidatePath("/billing/pos");
  revalidatePath("/billing/invoices/new");
  return { ok: true, added, updated, errors };
}
