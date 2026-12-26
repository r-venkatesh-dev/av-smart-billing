import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Check,
  Download,
  Globe,
  MailCheck,
  Monitor,
  ReceiptText,
  Smartphone,
} from "lucide-react";
import { GooglePlayIcon } from "@/components/platform-icons";
import { PublicPageIntro, PublicSite } from "@/components/public-site";
import { publicDownloads } from "@/lib/public-downloads";

export const metadata = {
  title: "Billing products",
  description:
    "AV Smartbilling Android app, Windows/Mac software, Web Billing Desk, and automatic Swiggy & Zomato Gmail order integration for invoices and reports.",
};

const products = [
  {
    icon: Smartphone,
    name: "AV Smartbilling Mobile",
    description:
      "Offline-first Android POS at the counter with Online Mode for cloud sync and Swiggy/Zomato orders.",
    features: [
      "Barcode scanning & quick counter POS",
      "A4, WhatsApp PDF & 58mm/80mm thermal receipts",
      "Swiggy & Zomato order invoices in Online Mode",
      "Live Dashboard, stock alerts & cloud backup",
    ],
    kind: "mobile",
  },
  {
    icon: Monitor,
    name: "AV Smartbilling Software",
    description:
      "Dedicated billing workspace for Windows PCs and Mac computers.",
    features: [
      "Professional invoices & payment tracking",
      "Customer ledger & inventory management",
      "Business reports & spreadsheet exports",
      "Google Sign-In & secure license control",
    ],
    kind: "desktop",
  },
  {
    icon: Globe,
    name: "AV Smartbilling Web Desk",
    description:
      "Instant browser access with Google Sign-In, Swiggy & Zomato Gmail sync, and multi-channel reports.",
    features: [
      "Connect store Gmail for Swiggy & Zomato sync",
      "Auto-generated delivery invoices & GST splits",
      "POS vs Swiggy vs Zomato revenue reports",
      "Manage products, customers & settings anywhere",
    ],
    kind: "web",
  },
] as const;

const integrationHighlights = [
  {
    icon: MailCheck,
    title: "Read-only Gmail connection",
    body: "Connect your client Gmail securely via Google OAuth to scan incoming Swiggy and Zomato order emails without manual entry.",
  },
  {
    icon: ReceiptText,
    title: "Automatic invoice creation",
    body: "Synced Swiggy and Zomato orders appear straight inside your Invoices screen with channel tags, totals, and A4/thermal print options.",
  },
  {
    icon: BarChart3,
    title: "Consolidated channel reports",
    body: "View combined Counter POS, Swiggy, and Zomato metrics on Dashboard cards and export clean sales reports for accounting.",
  },
];

export default function ProductsPage() {
  return (
    <PublicSite>
      <PublicPageIntro
        eyebrow="Products & Integrations"
        title="One billing ecosystem across Android, Desktop, and Web."
        description="Serve walk-in customers quickly, sync Swiggy and Zomato orders from Gmail into invoices and reports, and keep records backed up across every device."
      />
      <section className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="grid gap-5 lg:grid-cols-3">
          {products.map((product) => {
            const Icon = product.icon;
            return (
              <article
                key={product.name}
                className="flex flex-col border border-[#dfe3e1] bg-white p-6"
              >
                <div className="flex items-start gap-3.5">
                  <span className="grid size-11 shrink-0 place-items-center bg-[#e6f2f0] text-[#057c73]">
                    <Icon size={22} />
                  </span>
                  <div>
                    <h2 className="text-xl text-[#1d2024]">{product.name}</h2>
                    <p className="mt-1 text-xs leading-5 text-[#6d716f]">
                      {product.description}
                    </p>
                  </div>
                </div>
                <ul className="mt-5 flex-1 space-y-2.5 text-xs text-[#475467]">
                  {product.features.map((feature) => (
                    <li key={feature} className="flex gap-2">
                      <Check
                        size={15}
                        className="mt-0.5 shrink-0 text-[#057c73]"
                      />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-6 border-t border-[#eef0f4] pt-4">
                  {product.kind === "mobile" ? (
                    <a
                      href={publicDownloads.playStoreUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Get AV Smartbilling on Google Play"
                      className="focus-ring inline-flex min-h-11 items-center gap-3 rounded-md bg-[#171a1f] px-4 text-white shadow-sm transition hover:bg-black"
                    >
                      <GooglePlayIcon className="size-6 shrink-0" />
                      <span className="text-left">
                        <small className="block text-[8px] font-medium uppercase tracking-[.14em] text-white/75">
                          Get it on
                        </small>
                        <strong className="block text-sm leading-4">
                          Google Play
                        </strong>
                      </span>
                    </a>
                  ) : product.kind === "desktop" ? (
                    <Link
                      href="/downloads"
                      className="focus-ring inline-flex min-h-11 items-center gap-2 bg-[#057c73] px-5 text-[10px] font-bold uppercase tracking-[.1em] text-white hover:bg-[#035f58]"
                    >
                      <Download size={16} />
                      Download software
                    </Link>
                  ) : (
                    <Link
                      href="/login"
                      className="focus-ring inline-flex min-h-11 items-center gap-2 border border-[#057c73] px-5 text-[10px] font-bold uppercase tracking-[.1em] text-[#035f58] hover:bg-[#e6f2f0]"
                    >
                      Open Web Billing Desk
                      <ArrowRight size={15} />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <section className="mt-8 border border-[#dfe3e1] bg-white p-6 sm:p-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#057c73]">
                Automated Delivery Workflow
              </p>
              <h2 className="mt-2 text-2xl text-[#1d2024] sm:text-3xl">
                Swiggy &amp; Zomato order integration for invoices and reports.
              </h2>
              <p className="mt-2 text-xs leading-5 text-[#6d716f] sm:text-sm">
                Included with paid online plans. Connect your store Gmail once
                to bring delivery order confirmations directly into your Invoices,
                Dashboard, and Reports across Web and Android Online Mode.
              </p>
            </div>
            <Link
              href="/plans"
              className="focus-ring inline-flex shrink-0 items-center gap-2 bg-[#057c73] px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.1em] text-white hover:bg-[#035f58]"
            >
              See Paid Plans <ArrowRight size={14} />
            </Link>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {integrationHighlights.map(({ icon: Icon, title, body }) => (
              <article
                key={title}
                className="border border-[#e5e9e7] bg-[#f7f8f7] p-5"
              >
                <Icon size={20} className="text-[#057c73]" />
                <h3 className="mt-3 text-lg text-[#1d2024]">{title}</h3>
                <p className="mt-1.5 text-xs leading-5 text-[#6d716f]">
                  {body}
                </p>
              </article>
            ))}
          </div>
        </section>

        <div className="mt-6 flex flex-col gap-3 border border-[#057c73] bg-[#e6f2f0] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl text-[#1d2024]">
              Ready to streamline your shop billing?
            </h2>
            <p className="mt-1 text-xs leading-5 text-[#475467]">
              Sign in with Google to start on Free Starter or upgrade to unlock
              Online Mode, Cloud Backup, and Swiggy &amp; Zomato sync.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <Link
              href="/login"
              className="border border-[#057c73] bg-white px-4 py-3 text-center text-[10px] font-bold uppercase tracking-[.1em] text-[#035f58]"
            >
              Sign in Free
            </Link>
            <Link
              href="/plans"
              className="bg-[#057c73] px-5 py-3 text-center text-[10px] font-bold uppercase tracking-[.1em] text-white"
            >
              View plans and purchase
            </Link>
          </div>
        </div>
      </section>
    </PublicSite>
  );
}
