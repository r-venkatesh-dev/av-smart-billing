"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { StatusBadge } from "@/components/ui";
import { Pagination } from "@/components/ui/pagination";
import { formatDate, formatMoney } from "@/lib/format";

export interface SubscriptionOrderItem {
  id: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  email: string;
  planName: string;
  amountInPaise: number;
  status: string;
  failureDescription?: string | null;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  attemptCount: number;
  createdAt: string;
  paidAt?: string | null;
  customerId?: string | null;
  licenseId?: string | null;
}

export function AdminSubscriptionsTable({
  orders,
}: {
  orders: SubscriptionOrderItem[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = useMemo(() => {
    let result = orders;
    if (statusFilter !== "ALL") {
      result = result.filter((o) => o.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (o) =>
          o.companyName.toLowerCase().includes(q) ||
          o.contactPerson.toLowerCase().includes(q) ||
          o.phone.toLowerCase().includes(q) ||
          o.email.toLowerCase().includes(q) ||
          o.planName.toLowerCase().includes(q) ||
          (o.razorpayOrderId && o.razorpayOrderId.toLowerCase().includes(q)) ||
          (o.razorpayPaymentId && o.razorpayPaymentId.toLowerCase().includes(q)),
      );
    }
    return result;
  }, [orders, search, statusFilter]);

  const totalItems = filtered.length;
  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  return (
    <div className="surface overflow-hidden">
      {/* Search & Filter */}
      <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by company, customer, order ID, plan…"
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
            { label: "Paid", value: "PAID" },
            { label: "Pending", value: "PENDING" },
            { label: "Failed", value: "FAILED" },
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
        <table className="w-full min-w-[1180px] text-left text-sm">
          <thead className="bg-[#fafbfc] text-[11px] uppercase tracking-wide text-[#98a2b3]">
            <tr>
              {["Shop", "Plan", "Amount", "Payment", "Razorpay", "Created", "Records"].map(
                (heading) => (
                  <th key={heading} className="px-5 py-3 font-semibold">
                    {heading}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef0f4]">
            {paginated.map((order) => (
              <tr key={order.id} className="align-top hover:bg-[#fafaff] transition">
                <td className="px-5 py-4">
                  <strong className="block text-[#344054]">{order.companyName}</strong>
                  <span className="mt-1 block text-xs text-[#667085]">
                    {order.contactPerson} · {order.phone}
                  </span>
                  <span className="block text-xs text-[#98a2b3]">{order.email}</span>
                </td>
                <td className="px-5 py-4 font-medium">{order.planName}</td>
                <td className="px-5 py-4 font-semibold">{formatMoney(order.amountInPaise)}</td>
                <td className="px-5 py-4">
                  <StatusBadge status={order.status} />
                  {order.failureDescription ? (
                    <span className="mt-2 block max-w-56 text-xs leading-5 text-rose-700">
                      {order.failureDescription}
                    </span>
                  ) : null}
                </td>
                <td className="px-5 py-4 font-mono text-[11px] leading-5 text-[#667085]">
                  <span className="block">Order: {order.razorpayOrderId ?? "—"}</span>
                  <span className="block">Payment: {order.razorpayPaymentId ?? "—"}</span>
                  <span className="block font-sans">
                    {order.attemptCount} attempt{order.attemptCount === 1 ? "" : "s"}
                  </span>
                </td>
                <td className="px-5 py-4 text-[#667085]">
                  {formatDate(order.createdAt)}
                  {order.paidAt ? (
                    <span className="mt-1 block text-xs">Paid {formatDate(order.paidAt)}</span>
                  ) : null}
                </td>
                <td className="px-5 py-4">
                  <div className="flex flex-col items-start gap-1">
                    {order.customerId ? (
                      <Link
                        className="font-semibold text-[#057c73] hover:underline"
                        href={`/admin/customers/${order.customerId}`}
                      >
                        Customer
                      </Link>
                    ) : (
                      <span className="text-[#98a2b3]">Customer pending</span>
                    )}
                    {order.licenseId ? (
                      <Link
                        className="font-semibold text-[#057c73] hover:underline"
                        href={`/admin/licenses/${order.licenseId}`}
                      >
                        License
                      </Link>
                    ) : (
                      <span className="text-[#98a2b3]">License pending</span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!paginated.length ? (
        <div className="p-10 text-center text-sm text-[#667085]">
          {orders.length === 0
            ? "No public subscription purchases yet."
            : "No purchases match your search criteria."}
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
