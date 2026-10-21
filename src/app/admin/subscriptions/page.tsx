import { AdminSubscriptionsTable } from "@/components/admin-subscriptions-table";
import { PageHeader } from "@/components/ui";
import { listAdminSubscriptionOrders } from "@/data/admin";

export const metadata = { title: "Subscriptions" };

export default async function SubscriptionsPage() {
  const orders = await listAdminSubscriptionOrders();
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Online sales"
        title="Subscriptions"
        description="Review public purchases, Razorpay status, generated customers, and issued licenses."
      />
      <AdminSubscriptionsTable orders={orders} />
    </div>
  );
}
