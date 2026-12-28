import { SubscriptionCheckout } from "@/app/subscribe/subscription-checkout";
import { PublicSite } from "@/components/public-site";
import { getBillingAccess } from "@/lib/billing-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePlanOffers } from "@/lib/discounts";

export const metadata = { title: "Choose a plan" };
export const dynamic = "force-dynamic";

export default async function SubscribePage({ searchParams }: PageProps<"/subscribe">) {
  const requestedPlan = (await searchParams).plan;
  const supabase = createAdminClient();
  const [plansRes, billingAccess] = await Promise.all([
    supabase
      .from("plans")
      .select("*")
      .eq("is_publicly_visible", true)
      .in("status", ["ACTIVE", "INACTIVE"])
      .order("price_in_paise"),
    getBillingAccess(),
  ]);
  const { data, error } = plansRes;
  const plans = error
    ? []
    : (data ?? [])
        .filter(
          (plan) =>
            !(plan as Record<string, unknown>).is_free_plan &&
            Boolean(plan.is_publicly_visible) &&
            (plan.status === "ACTIVE" || plan.status === "INACTIVE"),
        )
        .map((plan) => ({
        id: plan.id,
        name: plan.name,
        description: plan.description,
        features: Array.isArray(plan.features) ? plan.features.filter((feature: unknown): feature is string => typeof feature === "string") : [],
        allowOnlineBilling: plan.allow_online_billing,
        allowCloudBackup: plan.allow_cloud_backup,
        allowReportsExports: plan.allow_reports_exports,
        maxDevices: plan.max_devices,
        validationWindowDays: plan.validation_window_days,
        priceInPaise: Number(plan.price_in_paise),
        interval: plan.interval as "WEEK" | "MONTH" | "QUARTER" | "YEAR",
        purchasable: plan.status === "ACTIVE",
        newUserDiscountType: ((plan as Record<string, unknown>).new_user_discount_type || "NONE") as "NONE" | "FLAT" | "PERCENTAGE",
        newUserDiscountValue: Number((plan as Record<string, unknown>).new_user_discount_value ?? 0),
        offers: normalizePlanOffers(
          (plan as Record<string, unknown>).offers,
          (plan as Record<string, unknown>).new_user_discount_type as string,
          Number((plan as Record<string, unknown>).new_user_discount_value ?? 0),
        ),
      }));

  let initialDetails: {
    companyName: string;
    contactPerson: string;
    email: string;
    phone: string;
    gstin: string;
    address: string;
  } | undefined;

  if (billingAccess?.licenseId) {
    const licRes = await supabase
      .from("licenses")
      .select("customer_id")
      .eq("id", billingAccess.licenseId)
      .maybeSingle();
    if (licRes.data?.customer_id) {
      const custRes = await supabase
        .from("customers")
        .select("company_name, contact_person, email, phone, gstin, address")
        .eq("id", licRes.data.customer_id)
        .maybeSingle();
      if (custRes.data) {
        initialDetails = {
          companyName: custRes.data.company_name ?? "",
          contactPerson: custRes.data.contact_person ?? "",
          email: custRes.data.email ?? "",
          phone: custRes.data.phone ?? "",
          gstin: custRes.data.gstin ?? "",
          address: custRes.data.address ?? "",
        };
      }
    }
  }

  const initialPlanId = typeof requestedPlan === "string" && plans.some((plan) => plan.id === requestedPlan && plan.purchasable) ? requestedPlan : undefined;
  return (
    <PublicSite>
      <section className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-5 max-w-3xl">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#057c73]">
            Upgrade or renew plan
          </p>
          <h1 className="mt-2 text-3xl tracking-[-.035em] sm:text-4xl">
            Start billing with confidence.
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#6d716f]">
            Choose a paid plan with online billing, cloud backup, Swiggy &amp; Zomato Gmail sync, and unlimited products. Your plan activates automatically when you sign in with the same email.
          </p>
        </div>
        <SubscriptionCheckout
          plans={plans}
          plansUnavailable={Boolean(error)}
          initialPlanId={initialPlanId}
          initialDetails={initialDetails}
          hasActiveWebSession={Boolean(billingAccess?.licenseId)}
        />
      </section>
    </PublicSite>
  );
}
