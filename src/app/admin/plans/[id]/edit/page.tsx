import { notFound } from "next/navigation";
import { PlanForm } from "@/components/admin-forms";
import { PageHeader } from "@/components/ui";
import { listAdminPlans } from "@/data/admin";

export default async function EditPlanPage({ params }: PageProps<"/admin/plans/[id]/edit">) {
  const { id } = await params;
  const plan = (await listAdminPlans()).find((item) => item.id === id);
  if (!plan) notFound();
  return <div className="space-y-5"><PageHeader backHref="/admin/plans" eyebrow="Configuration" title="Edit plan" description="Update plan pricing, limits and capabilities." /><PlanForm plan={plan} /></div>;
}
