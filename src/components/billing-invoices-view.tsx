"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Eye, Printer, Search } from "lucide-react";
import { ChannelBadge, type InvoiceChannel } from "@/components/channel-badge";
import { GmailSyncButton } from "@/components/gmail-sync-button";
import { StatusBadge } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";

export interface BillingInvoiceRow {
  id: string;
  invoiceNumber: string;
  customerName: string;
  issuedAt: string;
  status: string;
  totalInPaise: number;
  paidInPaise: number;
  externalSource: InvoiceChannel;
  externalOrderId: string | null;
}

export function BillingInvoicesView({
  invoices,
  gmailConnected,
}: {
  invoices: BillingInvoiceRow[];
  gmailConnected: boolean;
}) {
  const [channel, setChannel] = useState<"ALL" | InvoiceChannel>("ALL");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => {
    let direct = 0;
    let swiggy = 0;
    let zomato = 0;
    for (const inv of invoices) {
      if (inv.externalSource === "SWIGGY") swiggy++;
      else if (inv.externalSource === "ZOMATO") zomato++;
      else direct++;
    }
    return { all: invoices.length, direct, swiggy, zomato };
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (channel !== "ALL" && inv.externalSource !== channel) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.externalOrderId ?? "").toLowerCase().includes(q) ||
        inv.externalSource.toLowerCase().includes(q)
      );
    });
  }, [channel, invoices, query]);

  const tabs: Array<{
    id: "ALL" | InvoiceChannel;
    label: string;
    count: number;
  }> = [
    { id: "ALL", label: "All invoices", count: counts.all },
    { id: "DIRECT", label: "Direct / POS", count: counts.direct },
    { id: "SWIGGY", label: "Swiggy", count: counts.swiggy },
    { id: "ZOMATO", label: "Zomato", count: counts.zomato },
  ];

  return (
    <div className="space-y-4">
      <div className="surface flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((tab) => {
            const active = channel === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setChannel(tab.id)}
                className={`focus-ring inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? "border-[#057c73] bg-[#057c73] text-white"
                    : "border-[#e0e4ec] bg-white text-[#475467] hover:bg-[#f8fafc]"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                    active ? "bg-white/20 text-white" : "bg-[#f2f4f7] text-[#344054]"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="relative block w-full sm:w-64">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#98a2b3]"
              size={16}
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search invoice, customer, order ID…"
              className="focus-ring h-10 w-full rounded-xl border border-[#e0e4ec] bg-white pl-9 pr-3 text-xs placeholder:text-[#98a2b3]"
            />
          </label>
          {gmailConnected ? (
            <GmailSyncButton compact label="Sync Gmail" />
          ) : (
            <Link
              href="/billing/settings"
              className="focus-ring inline-flex h-9 items-center rounded-xl border border-[#dfe3e1] bg-white px-3.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#057c73] hover:bg-[#f7fbfa]"
            >
              Connect Gmail
            </Link>
          )}
        </div>
      </div>

      <div className="surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-sm">
            <thead className="bg-[#fafbfc] text-[11px] uppercase tracking-wide text-[#98a2b3]">
              <tr>
                {[
                  "Invoice",
                  "Channel",
                  "Customer",
                  "Issued",
                  "Total",
                  "Paid",
                  "Balance",
                  "Status",
                ].map((heading) => (
                  <th key={heading} className="px-6 py-3">
                    {heading}
                  </th>
                ))}
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef0f4]">
              {filtered.map((invoice) => (
                <tr key={invoice.id} className="transition hover:bg-[#f7f8f7]">
                  <td className="px-6 py-4">
                    <Link
                      href={`/billing/invoices/${invoice.id}`}
                      className="font-mono text-xs font-semibold text-[#057c73] hover:underline"
                    >
                      {invoice.invoiceNumber}
                    </Link>
                    {invoice.externalOrderId ? (
                      <p className="mt-0.5 text-[11px] text-[#667085]">
                        Order #{invoice.externalOrderId}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-6 py-4">
                    <ChannelBadge source={invoice.externalSource} showDirect />
                  </td>
                  <td className="px-6 py-4 font-semibold">{invoice.customerName}</td>
                  <td className="px-6 py-4 text-[#667085]">
                    {formatDate(invoice.issuedAt)}
                  </td>
                  <td className="px-6 py-4 font-medium">
                    {formatMoney(invoice.totalInPaise)}
                  </td>
                  <td className="px-6 py-4 text-emerald-700">
                    {formatMoney(invoice.paidInPaise)}
                  </td>
                  <td className="px-6 py-4 text-[#667085]">
                    {formatMoney(invoice.totalInPaise - invoice.paidInPaise)}
                  </td>
                  <td className="px-6 py-4">
                    <StatusBadge status={invoice.status} />
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex justify-end gap-2">
                      <Link
                        href={`/billing/invoices/${invoice.id}`}
                        className="focus-ring inline-flex h-9 items-center gap-2 border border-[#dfe3e1] px-3 text-[10px] font-bold uppercase tracking-[.08em] text-[#057c73]"
                      >
                        <Eye size={14} />
                        View
                      </Link>
                      <Link
                        href={`/billing/invoices/${invoice.id}?print=1`}
                        className="focus-ring inline-flex h-9 items-center gap-2 border border-[#dfe3e1] px-3 text-[10px] font-bold uppercase tracking-[.08em] text-[#26272a]"
                      >
                        <Printer size={14} />
                        Print
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length ? (
          <p className="p-10 text-center text-sm text-[#667085]">
            {invoices.length
              ? "No invoices match the selected channel or search."
              : "No invoices yet."}
          </p>
        ) : null}
      </div>
    </div>
  );
}
