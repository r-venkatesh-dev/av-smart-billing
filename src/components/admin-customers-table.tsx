"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { CustomerRowActions } from "@/components/customer-row-actions";
import { StatusBadge } from "@/components/ui";
import { Pagination } from "@/components/ui/pagination";
import { formatDate } from "@/lib/format";

export interface CustomerItem {
  id: string;
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  gstin: string | null;
  licenseCount: number;
  status: string;
  createdAt: string;
}

export function AdminCustomersTable({
  customers,
  canEdit,
  canDelete,
}: {
  customers: CustomerItem[];
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = useMemo(() => {
    let result = customers;
    if (statusFilter !== "ALL") {
      result = result.filter((c) => c.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (c) =>
          c.companyName.toLowerCase().includes(q) ||
          c.contactPerson.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.gstin && c.gstin.toLowerCase().includes(q)),
      );
    }
    return result;
  }, [customers, search, statusFilter]);

  const totalItems = filtered.length;
  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  return (
    <div className="surface overflow-hidden">
      {/* Search & Filters */}
      <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by company, name, phone, email, GSTIN…"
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
            { label: "Inactive", value: "INACTIVE" },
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
        <table className="w-full min-w-[1020px] text-left text-sm">
          <thead className="bg-[#fafbfc] text-[11px] uppercase tracking-wide text-[#98a2b3]">
            <tr>
              {["Company", "Contact", "GSTIN", "Licenses", "Joined", "Status"].map((heading) => (
                <th key={heading} className="px-6 py-3 font-semibold">
                  {heading}
                </th>
              ))}
              <th className="sticky right-0 bg-[#fafbfc] px-6 py-3 text-right font-semibold">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef0f4]">
            {paginated.map((customer) => (
              <tr key={customer.id} className="transition hover:bg-[#fafaff]">
                <td className="px-6 py-4">
                  <Link
                    href={`/admin/customers/${customer.id}`}
                    className="font-semibold text-[#344054] hover:text-[#5b4df5]"
                  >
                    {customer.companyName}
                  </Link>
                  <span className="mt-0.5 block text-xs text-[#98a2b3]">{customer.email}</span>
                </td>
                <td className="px-6 py-4">
                  <span className="font-medium text-[#475467]">{customer.contactPerson}</span>
                  <span className="mt-0.5 block text-xs text-[#98a2b3]">{customer.phone}</span>
                </td>
                <td className="px-6 py-4 font-mono text-xs text-[#667085]">{customer.gstin ?? "—"}</td>
                <td className="px-6 py-4 text-[#667085]">{customer.licenseCount}</td>
                <td className="px-6 py-4 text-[#667085]">{formatDate(customer.createdAt)}</td>
                <td className="px-6 py-4">
                  <StatusBadge status={customer.status} />
                </td>
                <td className="sticky right-0 bg-white px-6 py-4">
                  <CustomerRowActions
                    id={customer.id}
                    name={customer.companyName}
                    canEdit={canEdit}
                    canDelete={canDelete}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!paginated.length ? (
        <div className="p-10 text-center text-sm text-[#667085]">
          {customers.length === 0
            ? "No customers found."
            : "No customers match your search criteria."}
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
