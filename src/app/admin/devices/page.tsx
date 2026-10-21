import { AdminDevicesTable } from "@/components/admin-devices-table";
import { PageHeader } from "@/components/ui";
import { listAdminDevices } from "@/data/admin";

export const metadata = { title: "Devices" };

export default async function DevicesPage() {
  const devices = await listAdminDevices();
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Activations"
        title="Devices"
        description="Monitor activated computers and device-slot usage."
      />
      <AdminDevicesTable devices={devices} />
    </div>
  );
}
