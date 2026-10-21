import { CustomerForm } from "@/components/admin-forms";
import { PageHeader } from "@/components/ui";

export default function NewCustomerPage() {
  return (
    <div className="space-y-5">
      <PageHeader
        backHref="/admin/customers"
        eyebrow="Management"
        title="Add customer"
        description="Add a new business or customer profile."
      />
      <CustomerForm />
    </div>
  );
}
