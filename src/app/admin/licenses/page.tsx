import { AdminLicensesTable } from "@/components/admin-licenses-table";
import { PageHeader } from "@/components/ui";
import { listAdminLicenses } from "@/data/admin";
import { requireAdminRole } from "@/lib/auth/authorization";

export const metadata = { title: "Licenses" };

export default async function LicensesPage() {
  const [licenses, admin] = await Promise.all([listAdminLicenses(), requireAdminRole()]);
  const active = licenses.filter((license) => license.status === "ACTIVE").length;
  const expiring = licenses.filter((license) => license.isExpiringSoon).length;
  const restricted = licenses.filter((license) => license.status === "SUSPENDED" || license.status === "REVOKED").length;
  const canReveal = admin.role === "OWNER" || admin.role === "ADMIN";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Entitlements"
        title="Licenses"
        description="Generate, activate and manage customer software licenses."
        actionLabel="Generate license"
        actionHref="/admin/licenses/new"
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="surface p-4">
          <p className="text-xs text-[#667085]">Active</p>
          <strong className="mt-1 block text-2xl font-bold">{active}</strong>
        </div>
        <div className="surface p-4">
          <p className="text-xs text-[#667085]">Expiring in 30 days</p>
          <strong className="mt-1 block text-2xl font-bold text-amber-600">{expiring}</strong>
        </div>
        <div className="surface p-4">
          <p className="text-xs text-[#667085]">Suspended or revoked</p>
          <strong className="mt-1 block text-2xl font-bold text-rose-600">{restricted}</strong>
        </div>
      </div>
      <AdminLicensesTable licenses={licenses} canReveal={canReveal} />
    </div>
  );
}
