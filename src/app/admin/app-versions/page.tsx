import { Smartphone, CheckCircle2, AlertCircle, Apple } from "lucide-react";
import { CreateVersionButton } from "@/components/app-version-dialogs";
import { AdminAppVersionsTable } from "@/components/admin-app-versions-table";
import { listAppVersions } from "@/data/admin";

export const metadata = { title: "Mobile App Versions" };

export default async function AppVersionsPage() {
  const versions = await listAppVersions();

  const activeAndroid = versions.filter(
    (v) => v.platform === "android" && v.isActive,
  );
  const activeIos = versions.filter((v) => v.platform === "ios" && v.isActive);
  const maxBuild = versions.reduce(
    (acc, v) => Math.max(acc, v.latestBuildNumber),
    0,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-[.18em] text-[#057c73]">
            Release Management
          </span>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-[#111322]">
            Mobile App Versions
          </h1>
          <p className="mt-0.5 text-xs text-[#667085]">
            Manage Android and iOS mobile app releases and update policies.
          </p>
        </div>
        <CreateVersionButton />
      </div>

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="surface p-4">
          <div className="flex items-center justify-between text-[#667085]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Total Releases
            </span>
            <span className="grid size-7 place-items-center rounded-lg bg-teal-50 text-[#057c73]">
              <Smartphone size={15} />
            </span>
          </div>
          <strong className="mt-1.5 block text-2xl font-bold text-[#101828]">
            {versions.length}
          </strong>
          <span className="text-[10px] text-[#667085]">All versions</span>
        </div>

        <div className="surface p-4">
          <div className="flex items-center justify-between text-[#667085]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Active Android
            </span>
            <span className="grid size-7 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
              <CheckCircle2 size={15} />
            </span>
          </div>
          <strong className="mt-1.5 block text-2xl font-bold text-emerald-600">
            {activeAndroid[0]?.latestVersion || "—"}
          </strong>
          <span className="text-[10px] text-[#667085]">
            {activeAndroid[0]
              ? `Build #${activeAndroid[0].latestBuildNumber} active`
              : "No active build"}
          </span>
        </div>

        <div className="surface p-4">
          <div className="flex items-center justify-between text-[#667085]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Active iOS
            </span>
            <span className="grid size-7 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
              <Apple size={15} />
            </span>
          </div>
          <strong className="mt-1.5 block text-2xl font-bold text-indigo-600">
            {activeIos[0]?.latestVersion || "—"}
          </strong>
          <span className="text-[10px] text-[#667085]">
            {activeIos[0]
              ? `Build #${activeIos[0].latestBuildNumber} active`
              : "No active build"}
          </span>
        </div>

        <div className="surface p-4">
          <div className="flex items-center justify-between text-[#667085]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Highest Build #
            </span>
            <span className="grid size-7 place-items-center rounded-lg bg-amber-50 text-amber-600">
              <AlertCircle size={15} />
            </span>
          </div>
          <strong className="mt-1.5 block text-2xl font-bold text-amber-600">
            {maxBuild || 0}
          </strong>
          <span className="text-[10px] text-[#667085]">Latest build ceiling</span>
        </div>
      </div>

      {/* Versions Table */}
      <AdminAppVersionsTable versions={versions} />
    </div>
  );
}
