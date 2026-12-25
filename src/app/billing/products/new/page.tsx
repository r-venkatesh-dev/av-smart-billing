import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { BillingProductForm } from "@/components/billing-forms";
import { PageHeader } from "@/components/ui";
import { getBillingBusiness } from "@/data/billing";
import { createBillingDataClient, getBillingAccess } from "@/lib/billing-access";

export default async function Page() {
  const [access, business] = await Promise.all([getBillingAccess(), getBillingBusiness()]);
  if (!business) redirect("/billing/settings");

  let limitReached = false;
  let currentCount = 0;
  const maxProducts = access?.maxProducts ?? null;

  if (maxProducts !== null) {
    const supabase = await createBillingDataClient();
    const { count } = await supabase
      .from("billing_products")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id);
    currentCount = count ?? 0;
    limitReached = currentCount >= maxProducts;
  }

  return (
    <div className="space-y-7">
      <PageHeader
        backHref="/billing/products"
        eyebrow={business.companyName}
        title="Add product"
        description={
          maxProducts !== null
            ? `Free Starter plan product quota: ${currentCount} / ${maxProducts} products used.`
            : "Create a product with pricing, tax and stock."
        }
      />
      {limitReached && maxProducts !== null ? (
        <section className="surface p-6 max-w-xl space-y-3 border-amber-200 bg-amber-50/40">
          <div className="flex items-center gap-2 text-amber-800">
            <Lock size={18} />
            <h2 className="text-base font-bold">Free Plan Limit Reached ({currentCount} / {maxProducts})</h2>
          </div>
          <p className="text-sm text-[#475467]">
            Your Free Starter plan supports up to {maxProducts} products. Existing products remain available for billing and reports. Upgrade to a paid plan to add unlimited products.
          </p>
          <Link
            href="/subscribe"
            className="inline-flex h-10 items-center justify-center rounded-xl bg-[#004d40] px-5 text-xs font-bold uppercase tracking-[.08em] text-white hover:opacity-95"
          >
            Upgrade Plan
          </Link>
        </section>
      ) : (
        <BillingProductForm />
      )}
    </div>
  );
}
