import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Barcode,
  Check,
  Globe,
  MailCheck,
  Monitor,
  Printer,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Sparkles,
  WifiOff,
} from "lucide-react";
import { PublicSite } from "@/components/public-site";

export const metadata = {
  title: "Billing software for shops",
  description:
    "AV Smartbilling provides Android, desktop, and web POS billing, automatic Swiggy and Zomato order invoices from Gmail, channel reports, inventory, and thermal printing.",
};

const highlights = [
  {
    icon: Barcode,
    title: "Fast POS & scanning",
    detail: "Barcode scanning, item discounts, GST totals, and quick counter checkout.",
  },
  {
    icon: MailCheck,
    title: "Swiggy & Zomato sync",
    detail: "Auto-fetch delivery order emails from Gmail into invoices and reports.",
  },
  {
    icon: Printer,
    title: "A4, PDF & thermal bills",
    detail: "Share WhatsApp bills or print A4, 58mm, and 80mm thermal receipts.",
  },
  {
    icon: WifiOff,
    title: "Offline-first + cloud",
    detail: "Bill offline forever on Free Starter or unlock Online Mode & cloud backup.",
  },
];

const sampleOrders = [
  {
    invoice: "INV-SWG-4092",
    channel: "Swiggy",
    detail: "Auto-synced via Gmail",
    amount: "₹640.00",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  {
    invoice: "INV-ZMT-8814",
    channel: "Zomato",
    detail: "Auto-synced via Gmail",
    amount: "₹485.00",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  {
    invoice: "INV-POS-1023",
    channel: "Counter POS",
    detail: "UPI · Thermal receipt",
    amount: "₹1,120.00",
    badgeClass: "bg-[#e6f2f0] text-[#057c73] border-[#bddbd7]",
  },
];

const syncSteps = [
  {
    step: "01",
    icon: MailCheck,
    title: "Connect your store Gmail once",
    body: "Sign in with Google and grant read-only permission in Billing Settings. No complex webhook setup or aggregator middleware required.",
  },
  {
    step: "02",
    icon: ReceiptText,
    title: "Auto-generate Swiggy & Zomato invoices",
    body: "Incoming Swiggy and Zomato order emails are parsed automatically into itemized invoices inside your Invoices screen—ready for PDF, A4, or thermal print.",
  },
  {
    step: "03",
    icon: BarChart3,
    title: "Unified channel dashboard & reports",
    body: "Compare Counter POS, Swiggy, and Zomato totals side-by-side on your Dashboard and export GST/sales reports across Web and Android Online Mode.",
  },
];

export default function HomePage() {
  return (
    <PublicSite>
      {/* Hero */}
      <section className="border-b border-[#dfe3e1] bg-white">
        <div className="mx-auto grid max-w-[1400px] gap-8 px-4 py-9 sm:px-6 sm:py-12 lg:grid-cols-[1.1fr_.9fr] lg:items-center lg:gap-10 lg:px-8">
          <div>
            <div className="inline-flex items-center gap-2 border border-[#bddbd7] bg-[#e6f2f0] px-3 py-1 text-[10px] font-bold uppercase tracking-[.16em] text-[#057c73]">
              <Sparkles size={13} />
              Android · Desktop · Web Billing Desk
            </div>
            <h1 className="mt-4 max-w-2xl text-4xl leading-[1.05] tracking-[-.04em] text-[#1d2024] sm:text-5xl">
              Smart billing, invoices &amp; Swiggy/Zomato sync for busy shops.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-[#6d716f] sm:text-base">
              Run fast counter POS, manage inventory and customers, print A4 or
              thermal bills, and{" "}
              <strong className="font-semibold text-[#26272a]">
                automatically import Swiggy &amp; Zomato orders from Gmail into
                your Invoices and Reports
              </strong>
              —all from Android, desktop, or browser.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="focus-ring inline-flex h-11 items-center gap-2 bg-[#057c73] px-5 text-[11px] font-bold uppercase tracking-[.09em] text-white transition hover:bg-[#035f58]"
              >
                Start Free with Google <ArrowRight size={15} />
              </Link>
              <Link
                href="/plans"
                className="focus-ring inline-flex h-11 items-center border border-[#057c73] px-5 text-[11px] font-bold uppercase tracking-[.09em] text-[#035f58] transition hover:bg-[#e6f2f0]"
              >
                Compare plans
              </Link>
              <Link
                href="/downloads"
                className="focus-ring inline-flex h-11 items-center border border-[#dfe3e1] bg-[#f7f8f7] px-5 text-[11px] font-bold uppercase tracking-[.09em] text-[#26272a] transition hover:border-[#057c73]"
              >
                Download apps
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#475467]">
              {[
                "Free Starter offline plan (no expiry)",
                "Auto Swiggy & Zomato order invoices",
                "Secure Razorpay checkout",
              ].map((item) => (
                <span key={item} className="flex items-center gap-1.5">
                  <Check size={14} className="text-[#057c73]" />
                  {item}
                </span>
              ))}
            </div>
          </div>

          <aside className="border border-[#dfe3e1] bg-[#f7f8f7] p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-[#dfe3e1] pb-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#6d716f]">
                  Unified Billing Workspace
                </p>
                <h2 className="mt-1 text-2xl text-[#1d2024]">
                  POS + Delivery Channels
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 border border-[#bddbd7] bg-[#e6f2f0] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.1em] text-[#057c73]">
                <span className="size-1.5 rounded-full bg-[#057c73]" />
                Gmail Sync Live
              </span>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="border border-[#e5e9e7] bg-white p-3">
                <span className="text-[10px] font-bold uppercase tracking-[.1em] text-[#6d716f]">
                  Counter POS
                </span>
                <strong className="mt-1 block text-lg text-[#1d2024]">
                  ₹14,250
                </strong>
                <span className="text-[11px] text-[#057c73]">28 bills</span>
              </div>
              <div className="border border-[#e5e9e7] bg-white p-3">
                <span className="text-[10px] font-bold uppercase tracking-[.1em] text-amber-700">
                  Swiggy
                </span>
                <strong className="mt-1 block text-lg text-[#1d2024]">
                  ₹6,480
                </strong>
                <span className="text-[11px] text-[#6d716f]">14 auto-bills</span>
              </div>
              <div className="border border-[#e5e9e7] bg-white p-3">
                <span className="text-[10px] font-bold uppercase tracking-[.1em] text-rose-700">
                  Zomato
                </span>
                <strong className="mt-1 block text-lg text-[#1d2024]">
                  ₹5,190
                </strong>
                <span className="text-[11px] text-[#6d716f]">11 auto-bills</span>
              </div>
            </div>

            <div className="mt-3 border border-[#e5e9e7] bg-white p-3.5">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[.12em] text-[#6d716f]">
                <span>Auto-Generated Invoices</span>
                <span>Reports Updated</span>
              </div>
              <div className="mt-2.5 space-y-2">
                {sampleOrders.map((row) => (
                  <div
                    key={row.invoice}
                    className="flex items-center justify-between border-t border-[#f0f2f1] pt-2 text-xs first:border-0 first:pt-0"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`border px-1.5 py-0.5 text-[10px] font-bold ${row.badgeClass}`}
                      >
                        {row.channel}
                      </span>
                      <div>
                        <strong className="block font-semibold text-[#26272a]">
                          {row.invoice}
                        </strong>
                        <span className="text-[11px] text-[#6d716f]">
                          {row.detail}
                        </span>
                      </div>
                    </div>
                    <strong className="font-semibold text-[#1d2024]">
                      {row.amount}
                    </strong>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2.5">
              <div className="border border-[#e5e9e7] bg-white p-3">
                <Smartphone className="text-[#057c73]" size={18} />
                <strong className="mt-2 block text-xs">Android app</strong>
                <span className="block text-[11px] text-[#6d716f]">
                  Offline + Online POS
                </span>
              </div>
              <div className="border border-[#e5e9e7] bg-white p-3">
                <Monitor className="text-[#057c73]" size={18} />
                <strong className="mt-2 block text-xs">Desktop app</strong>
                <span className="block text-[11px] text-[#6d716f]">
                  Windows &amp; macOS
                </span>
              </div>
              <div className="border border-[#e5e9e7] bg-white p-3">
                <Globe className="text-[#057c73]" size={18} />
                <strong className="mt-2 block text-xs">Web desk</strong>
                <span className="block text-[11px] text-[#6d716f]">
                  Gmail sync &amp; reports
                </span>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* Swiggy & Zomato Integration Section */}
      <section className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="border border-[#dfe3e1] bg-white p-6 sm:p-8">
          <div className="grid gap-8 lg:grid-cols-[1.15fr_.85fr] lg:items-center">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#057c73]">
                Swiggy &amp; Zomato Integration
              </p>
              <h2 className="mt-2 text-3xl tracking-[-.03em] text-[#1d2024]">
                Every Swiggy &amp; Zomato order synced into Invoices and Reports.
              </h2>
              <p className="mt-2.5 max-w-2xl text-sm leading-6 text-[#6d716f]">
                Stop re-typing aggregator orders by hand. Link your store Gmail
                once and AV Smartbilling automatically pulls Swiggy &amp; Zomato
                order receipts into your billing desk and mobile Online Mode.
              </p>

              <div className="mt-6 grid gap-4 sm:grid-cols-3">
                {syncSteps.map(({ step, icon: Icon, title, body }) => (
                  <article
                    key={step}
                    className="border border-[#e5e9e7] bg-[#f7f8f7] p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="grid size-8 place-items-center bg-[#e6f2f0] text-[#057c73]">
                        <Icon size={17} />
                      </span>
                      <span className="text-[10px] font-bold tracking-[.14em] text-[#8a908d]">
                        {step}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base text-[#1d2024]">{title}</h3>
                    <p className="mt-1.5 text-xs leading-5 text-[#6d716f]">
                      {body}
                    </p>
                  </article>
                ))}
              </div>
            </div>

            <div className="border border-[#dfe3e1] bg-[#f7f8f7] p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-[#dfe3e1] pb-3.5">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#6d716f]">
                    Included in Paid Online Plans
                  </p>
                  <h3 className="mt-1 text-xl text-[#1d2024]">
                    Automated Invoices &amp; Channel Reports
                  </h3>
                </div>
                <BarChart3 className="text-[#057c73]" size={22} />
              </div>

              <div className="mt-4 space-y-3">
                <div className="bg-white p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Counter POS Sales</span>
                    <span>55% · Walk-in &amp; Counter</span>
                  </div>
                  <div className="mt-2 h-2 w-full bg-[#e6ecea]">
                    <div className="h-2 w-[55%] bg-[#057c73]" />
                  </div>
                </div>
                <div className="bg-white p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-amber-800">Swiggy Orders (Gmail)</span>
                    <span>25% · Auto-Invoiced</span>
                  </div>
                  <div className="mt-2 h-2 w-full bg-[#e6ecea]">
                    <div className="h-2 w-[25%] bg-amber-500" />
                  </div>
                </div>
                <div className="bg-white p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-rose-700">Zomato Orders (Gmail)</span>
                    <span>20% · Auto-Invoiced</span>
                  </div>
                  <div className="mt-2 h-2 w-full bg-[#e6ecea]">
                    <div className="h-2 w-[20%] bg-rose-500" />
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#dfe3e1] pt-4 text-xs text-[#475467]">
                <span>Works on Web Desk &amp; Android Online Mode</span>
                <Link
                  href="/products"
                  className="inline-flex items-center gap-1 font-bold uppercase tracking-[.08em] text-[#057c73] hover:underline"
                >
                  See workflow <ArrowRight size={13} />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Core highlights */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {highlights.map(({ icon: Icon, title, detail }) => (
            <article
              key={title}
              className="border border-[#dfe3e1] bg-white p-5 transition hover:border-[#8fc5c0]"
            >
              <span className="grid size-9 place-items-center bg-[#e6f2f0] text-[#057c73]">
                <Icon size={18} />
              </span>
              <h2 className="mt-3.5 text-lg text-[#1d2024]">{title}</h2>
              <p className="mt-1.5 text-xs leading-5 text-[#6d716f]">
                {detail}
              </p>
            </article>
          ))}
        </div>

        {/* Free Starter + Paid Upgrade Banner */}
        <div className="mt-6 flex flex-col gap-5 border border-[#057c73] bg-[#e6f2f0] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <ShieldCheck className="mt-0.5 shrink-0 text-[#057c73]" size={24} />
            <div>
              <h2 className="text-xl text-[#1d2024]">
                Start free with Google, upgrade anytime for Online &amp; Delivery Sync.
              </h2>
              <p className="mt-1 text-xs leading-5 text-[#475467] sm:text-sm">
                Free Starter gives lifetime offline POS, local invoices, reports,
                and up to 50 products. Paid plans unlock unlimited products,
                Online Mode, Cloud Backup, and Swiggy &amp; Zomato Gmail sync.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <Link
              href="/login"
              className="focus-ring border border-[#057c73] bg-white px-4 py-3 text-center text-[10px] font-bold uppercase tracking-[.1em] text-[#035f58] hover:bg-[#f7f8f7]"
            >
              Sign in Free
            </Link>
            <Link
              href="/plans"
              className="focus-ring bg-[#057c73] px-5 py-3 text-center text-[10px] font-bold uppercase tracking-[.1em] text-white hover:bg-[#035f58]"
            >
              View paid plans
            </Link>
          </div>
        </div>
      </section>
    </PublicSite>
  );
}
