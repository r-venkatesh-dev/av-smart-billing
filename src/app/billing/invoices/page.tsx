import { BillingInvoicesView } from "@/components/billing-invoices-view";
import { PageHeader } from "@/components/ui";
import { WorkspaceRequired } from "@/components/workspace-required";
import { getBillingBusiness, listBillingInvoices } from "@/data/billing";
import { getGmailConnectionStatus } from "@/lib/gmail-oauth";
import { syncGmailOrdersIfDue } from "@/lib/gmail-orders";

export default async function Page() {
  const existingBusiness = await getBillingBusiness();
  if (!existingBusiness) {
    return (
      <div className="space-y-7">
        <PageHeader
          eyebrow="Billing desk"
          title="Invoices"
          description="Set up a workspace before creating invoices."
        />
        <WorkspaceRequired />
      </div>
    );
  }

  await syncGmailOrdersIfDue(existingBusiness.id);
  const [{ business, invoices }, gmailStatus] = await Promise.all([
    listBillingInvoices(),
    getGmailConnectionStatus(existingBusiness.id),
  ]);

  if (!business) {
    return (
      <div className="space-y-7">
        <PageHeader
          eyebrow="Billing desk"
          title="Invoices"
          description="Set up a workspace before creating invoices."
        />
        <WorkspaceRequired />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow={business.companyName}
        title="Invoices"
        description="View POS bills and auto-synced Swiggy & Zomato order invoices, or print customer-ready PDFs."
        actionLabel="Create invoice"
        actionHref="/billing/invoices/new"
      />
      <BillingInvoicesView
        invoices={invoices}
        gmailConnected={gmailStatus.connected}
      />
    </div>
  );
}
