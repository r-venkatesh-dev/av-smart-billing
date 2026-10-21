import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { z } from "zod";

export const runtime = "nodejs";

const eligibilitySchema = z.object({
  phone: z.string().trim().min(5),
});

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = eligibilitySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { ok: false, message: "Enter a valid 10-digit mobile number." },
      { status: 400 },
    );
  }

  const raw = parsed.data.phone;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 10) {
    return Response.json(
      { ok: false, message: "Enter a valid 10-digit mobile number." },
      { status: 400 },
    );
  }

  const last10 = digits.slice(-10);
  const supabase = createAdminClient();

  // Check 1: Registered customers table
  const { count: customerCount, error: customerError } = await supabase
    .from("customers")
    .select("id", { count: "exact", head: true })
    .or(`phone.eq.${digits},phone.ilike.%${last10}%`);

  if (customerError) {
    console.error("Eligibility customer query failed:", customerError);
  }

  // Check 2: Completed subscription orders
  const { count: orderCount, error: orderError } = await supabase
    .from("subscription_orders")
    .select("id", { count: "exact", head: true })
    .or(`phone.eq.${digits},phone.ilike.%${last10}%`)
    .in("status", ["PAID", "PAYMENT_CAPTURED"]);

  if (orderError) {
    console.error("Eligibility subscription_orders query failed:", orderError);
  }

  const isFirstTimeCustomer = (customerCount ?? 0) === 0 && (orderCount ?? 0) === 0;

  // Check 3: Check if phone already used a Free Trial plan
  const [priorFreeOrders, priorFreeCustomers] = await Promise.all([
    supabase
      .from("subscription_orders")
      .select("id, status, amount_in_paise, plan_name, plans(price_in_paise, name)")
      .or(`phone.eq.${digits},phone.ilike.%${last10}%`)
      .in("status", ["PAID", "PAYMENT_CAPTURED"])
      .not("license_id", "is", null),
    supabase
      .from("customers")
      .select("id, licenses(id, plan_id, plans(price_in_paise, name))")
      .or(`phone.eq.${digits},phone.ilike.%${last10}%`),
  ]);

  const hasUsedFreeTrial =
    (priorFreeOrders.data ?? []).some((o) => {
      if (Number(o.amount_in_paise) === 0) return true;
      const p = Array.isArray(o.plans) ? o.plans[0] : o.plans;
      return (
        (p && (Number(p.price_in_paise) === 0 || p.name.toLowerCase().includes("trial") || p.name.toLowerCase().includes("free"))) ||
        (o.plan_name ?? "").toLowerCase().includes("trial") ||
        (o.plan_name ?? "").toLowerCase().includes("free")
      );
    }) ||
    (priorFreeCustomers.data ?? []).some((c) => {
      const licList = Array.isArray(c.licenses) ? c.licenses : c.licenses ? [c.licenses] : [];
      return licList.some((l: { plans?: { price_in_paise?: number; name?: string } | { price_in_paise?: number; name?: string }[] }) => {
        const p = Array.isArray(l.plans) ? l.plans[0] : l.plans;
        return p && (Number(p.price_in_paise) === 0 || p.name?.toLowerCase().includes("trial") || p.name?.toLowerCase().includes("free"));
      });
    });

  return Response.json({
    ok: true,
    phone: last10,
    isFirstTimeCustomer,
    hasUsedFreeTrial,
  });
}
