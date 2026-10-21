import { AdminCustomersTable } from "@/components/admin-customers-table";
import { PageHeader } from "@/components/ui";
import { listAdminCustomers } from "@/data/admin";
import { requireAdminRole } from "@/lib/auth/authorization";

export const metadata = { title: "Customers" };

export default async function CustomersPage() {
  const [customers, admin] = await Promise.all([listAdminCustomers(), requireAdminRole()]);
  const canEdit = admin.role !== "VIEWER";
  const canDelete = admin.role === "OWNER" || admin.role === "ADMIN";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Management"
        title="Customers"
        description="Manage every business using your billing platform."
        actionLabel="Add customer"
        actionHref="/admin/customers/new"
      />
      <AdminCustomersTable
        customers={customers}
        canEdit={canEdit}
        canDelete={canDelete}
      />
    </div>
  );
}
