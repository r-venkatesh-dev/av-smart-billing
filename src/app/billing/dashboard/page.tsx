import Link from "next/link";
import {
  ArrowUpRight,
  IndianRupee,
  Mail,
  Package,
  Plus,
  ReceiptText,
  ShoppingBag,
  Users,
} from "lucide-react";
import { ChannelBadge } from "@/components/channel-badge";
import { GmailSyncButton } from "@/components/gmail-sync-button";
import { PageHeader, StatusBadge } from "@/components/ui";
import { WorkspaceRequired } from "@/components/workspace-required";
import { getBillingBusiness, getBillingDashboard } from "@/data/billing";
import { formatDate, formatMoney } from "@/lib/format";
import { getBillingAccess } from "@/lib/billing-access";
import { getGmailConnectionStatus } from "@/lib/gmail-oauth";
import { syncGmailOrdersIfDue } from "@/lib/gmail-orders";

export const metadata = { title: "Billing dashboard" };

export default async function BillingDashboardPage() {
  const [access, existingBusiness] = await Promise.all([getBillingAccess(), getBillingBusiness()]);
  if (!existingBusiness) {
    return (
      <div className="space-y-7">
        <PageHeader
          eyebrow="Billing desk"
          title="Billing dashboard"
          description="Set up a business workspace to begin billing."
        />
        <WorkspaceRequired />
      </div>
    );
  }

  const canUseGmailSync = Boolean(access && !access.isFreePlan && access.allowOnlineBilling);
  if (canUseGmailSync) {
    await syncGmailOrdersIfDue(existingBusiness.id);
  }
  const [dashboard, gmailStatus] = await Promise.all([
    getBillingDashboard(),
    getGmailConnectionStatus(existingBusiness.id),
  ]);

  if (!dashboard) {
    return (
      <div className="space-y-7">
        <PageHeader
          eyebrow="Billing desk"
          title="Billing dashboard"
          description="Set up a business workspace to begin billing."
        />
        <WorkspaceRequired />
      </div>
    );
  }

  const metrics = [
    [
      "Today’s sales",
      formatMoney(dashboard.todaysSalesInPaise),
      "Direct + delivery orders",
      IndianRupee,
    ],
    [
      "Invoices today",
      String(dashboard.todaysInvoiceCount),
      "Issued & synced today",
      ReceiptText,
    ],
    ["Customers", String(dashboard.customerCount), "Active records", Users],
    [
      "Low stock items",
      String(dashboard.lowStockCount),
      "At or below threshold",
      Package,
    ],
  ] as const;

  const totalChannelSales =
    dashboard.channels.direct.salesInPaise +
    dashboard.channels.swiggy.salesInPaise +
    dashboard.channels.zomato.salesInPaise;

  const channelRows = [
    {
      label: "Direct / POS",
      count: dashboard.channels.direct.count,
      salesInPaise: dashboard.channels.direct.salesInPaise,
      barColor: "bg-[#057c73]",
      pillClass: "bg-[#e6f2f0] text-[#035f58]",
    },
    {
      label: "Swiggy (Gmail)",
      count: dashboard.channels.swiggy.count,
      salesInPaise: dashboard.channels.swiggy.salesInPaise,
      barColor: "bg-orange-500",
      pillClass: "bg-orange-50 text-orange-700",
    },
    {
      label: "Zomato (Gmail)",
      count: dashboard.channels.zomato.count,
      salesInPaise: dashboard.channels.zomato.salesInPaise,
      barColor: "bg-rose-500",
      pillClass: "bg-rose-50 text-rose-700",
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={dashboard.business.companyName}
        title="Billing dashboard"
        description="Live counter sales, auto-synced Swiggy & Zomato orders, and business health."
        actionLabel="Create invoice"
        actionHref="/billing/invoices/new"
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(([label, value, hint, Icon]) => (
          <article key={label} className="surface p-5">
            <div className="flex items-center justify-between">
              <span className="grid size-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                <Icon size={20} />
              </span>
              <ArrowUpRight size={17} className="text-[#98a2b3]" />
            </div>
            <p className="mt-5 text-sm text-[#667085]">{label}</p>
            <strong className="mt-1 block text-2xl">{value}</strong>
            <small className="mt-1 block text-emerald-700">{hint}</small>
          </article>
        ))}
      </section>

      <section className="surface p-6">
        <div className="flex flex-col gap-4 border-b border-[#eaecf0] pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e6f2f0] text-[#057c73]">
              <ShoppingBag size={20} />
            </span>
            <div>
              <h2 className="font-bold text-[#172034]">
                Order channels &amp; Gmail sync
              </h2>
              <p className="mt-0.5 text-xs text-[#667085]">
                {!canUseGmailSync
                  ? "Swiggy & Zomato Gmail Sync is included with paid plans. Upgrade to auto-import delivery orders."
                  : gmailStatus.connected
                    ? `Linked to ${gmailStatus.email}${
                        gmailStatus.lastSyncedAt
                          ? ` · Last synced ${new Date(gmailStatus.lastSyncedAt).toLocaleString("en-IN")}`
                          : ""
                      }`
                    : "Connect your store Gmail in Settings to auto-import Swiggy & Zomato orders into Invoices and Reports."}
              </p>
            </div>
          </div>
          {!canUseGmailSync ? (
            <Link
              href="/subscribe"
              className="focus-ring inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#004d40] px-4 text-[10px] font-bold uppercase tracking-[.1em] text-white hover:opacity-95"
            >
              Upgrade to Paid Plan
            </Link>
          ) : gmailStatus.connected ? (
            <GmailSyncButton />
          ) : (
            <Link
              href="/billing/settings"
              className="focus-ring inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#057c73] px-4 text-[10px] font-bold uppercase tracking-[.1em] text-white hover:bg-[#04665f]"
            >
              <Mail size={14} />
              Connect Gmail
            </Link>
          )}
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {channelRows.map((ch) => {
            const pct =
              totalChannelSales > 0
                ? Math.round((ch.salesInPaise / totalChannelSales) * 100)
                : 0;
            return (
              <div
                key={ch.label}
                className="rounded-xl border border-[#eaecf0] bg-[#fafbfc] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${ch.pillClass}`}
                  >
                    {ch.label}
                  </span>
                  <span className="text-xs font-semibold text-[#667085]">
                    {ch.count} {ch.count === 1 ? "order" : "orders"}
                  </span>
                </div>
                <strong className="mt-3 block text-xl text-[#172034]">
                  {formatMoney(ch.salesInPaise)}
                </strong>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#e6e9f0]">
                  <div
                    className={`h-full rounded-full ${ch.barColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#667085]">
                  {pct}% of recent revenue
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.45fr_.75fr]">
        <section className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#eaecf0] px-6 py-5">
            <div>
              <h2 className="font-bold">Recent invoices</h2>
              <p className="mt-1 text-xs text-[#98a2b3]">
                Latest POS bills and Swiggy / Zomato orders
              </p>
            </div>
            <Link
              href="/billing/invoices"
              className="text-xs font-bold text-[#5b4df5]"
            >
              View all
            </Link>
          </div>
          {dashboard.recentInvoices.length ? (
            <div className="divide-y divide-[#eef0f4]">
              {dashboard.recentInvoices.map((invoice) => (
                <div key={invoice.id} className="flex items-center gap-4 p-5">
                  <span className="grid size-10 place-items-center rounded-xl bg-[#f5f6fa] text-[#667085]">
                    <ReceiptText size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm">{invoice.customerName}</strong>
                      <ChannelBadge source={invoice.externalSource} />
                    </span>
                    <Link
                      href={`/billing/invoices/${invoice.id}`}
                      className="mt-0.5 block text-xs text-[#057c73] hover:underline"
                    >
                      {invoice.invoiceNumber} · {formatDate(invoice.issuedAt)}
                    </Link>
                  </span>
                  <strong className="text-sm">
                    {formatMoney(invoice.totalInPaise)}
                  </strong>
                  <StatusBadge status={invoice.status} />
                </div>
              ))}
            </div>
          ) : (
            <p className="p-8 text-center text-sm text-[#667085]">
              No invoices yet.
            </p>
          )}
        </section>
        <section className="surface p-6">
          <h2 className="font-bold">Quick actions</h2>
          <p className="mt-1 text-xs text-[#98a2b3]">Common billing tasks</p>
          <div className="mt-5 grid gap-3">
            {[
              ["New invoice", "/billing/invoices/new"],
              ["Quick POS", "/billing/pos"],
              ["View reports", "/billing/reports"],
              ["Record payment", "/billing/payments/new"],
            ].map(([label, href], index) => (
              <Link
                key={label}
                href={href}
                className={`focus-ring flex items-center justify-between rounded-xl border p-3.5 text-sm font-semibold ${
                  index === 0
                    ? "border-[#5b4df5] bg-[#5b4df5] text-white"
                    : "border-[#e0e4ec] text-[#475467] hover:bg-[#f8f8fb]"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Plus size={16} />
                  {label}
                </span>
                <ArrowUpRight size={15} />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
