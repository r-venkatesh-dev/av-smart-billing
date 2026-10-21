"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { KeyRound, Search, X } from "lucide-react";
import { LicenseKeyReveal } from "@/components/license-key-reveal";
import { LicenseRowActions } from "@/components/license-row-actions";
import { StatusBadge } from "@/components/ui";
import { Pagination } from "@/components/ui/pagination";
import { formatDate } from "@/lib/format";

export interface LicenseItem {
  id: string;
  maskedKey: string;
  recoverableKey: boolean;
  status: string;
  expiresAt: string;
  createdAt: string;
  activeDevices: number;
  maxDevices: number;
  customerName: string;
  planName: string;
  isExpiringSoon: boolean;
}

export function AdminLicensesTable({
  licenses,
  canReveal,
}: {
  licenses: LicenseItem[];
  canReveal: boolean;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = useMemo(() => {
    let result = licenses;
    if (statusFilter !== "ALL") {
      result = result.filter((lic) => lic.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (lic) =>
          lic.maskedKey.toLowerCase().includes(q) ||
          lic.customerName.toLowerCase().includes(q) ||
          lic.planName.toLowerCase().includes(q) ||
          lic.status.toLowerCase().includes(q),
      );
    }
    return result;
  }, [licenses, search, statusFilter]);

  const totalItems = filtered.length;
  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  return (
    <div className="surface overflow-hidden">
      {/* Controls: Search and Status Filters */}
      <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search licenses, customers, plans…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="focus-ring h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs text-slate-800 placeholder:text-slate-400 shadow-sm"
          />
          {search ? (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {[
            { label: "All", value: "ALL" },
            { label: "Active", value: "ACTIVE" },
            { label: "Suspended", value: "SUSPENDED" },
            { label: "Expired", value: "EXPIRED" },
            { label: "Revoked", value: "REVOKED" },
          ].map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => {
                setStatusFilter(tab.value);
                setPage(1);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                statusFilter === tab.value
                  ? "bg-[#057c73] text-white shadow-sm"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[950px] text-left text-sm">
          <thead className="bg-[#fafbfc] text-[11px] uppercase tracking-wide text-[#98a2b3]">
            <tr>
              {["License", "Customer", "Plan", "Devices", "Created", "Expires", "Status", "Actions"].map(
                (heading) => (
                  <th key={heading} className="px-6 py-3 font-semibold">
                    {heading}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef0f4]">
            {paginated.map((license) => (
              <tr key={license.id} className="hover:bg-[#fafaff] transition">
                <td className="px-6 py-4">
                  <span className="flex items-center gap-3">
                    <span className="grid size-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                      <KeyRound size={15} />
                    </span>
                    <Link
                      href={`/admin/licenses/${license.id}`}
                      className="font-mono text-xs font-semibold text-[#475467] hover:text-[#5b4df5]"
                    >
                      {license.maskedKey}
                    </Link>
                    {canReveal ? (
                      <LicenseKeyReveal
                        licenseId={license.id}
                        recoverable={license.recoverableKey}
                      />
                    ) : null}
                  </span>
                </td>
                <td className="px-6 py-4 font-semibold text-[#344054]">{license.customerName}</td>
                <td className="px-6 py-4 text-[#667085]">{license.planName}</td>
                <td className="px-6 py-4 text-[#667085]">
                  {license.activeDevices}/{license.maxDevices}
                </td>
                <td className="px-6 py-4 text-[#667085]">{formatDate(license.createdAt)}</td>
                <td className="px-6 py-4 text-[#667085]">{formatDate(license.expiresAt)}</td>
                <td className="px-6 py-4">
                  <StatusBadge status={license.status} />
                </td>
                <td className="px-6 py-4">
                  <LicenseRowActions
                    licenseId={license.id}
                    licenseKey={license.maskedKey}
                    customerName={license.customerName}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!paginated.length ? (
        <div className="p-10 text-center text-sm text-[#667085]">
          {licenses.length === 0
            ? "No licenses yet. Generate the first key for a customer."
            : "No licenses match your search criteria."}
        </div>
      ) : null}

      <Pagination
        totalItems={totalItems}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(newSize) => {
          setPageSize(newSize);
          setPage(1);
        }}
      />
    </div>
  );
}
