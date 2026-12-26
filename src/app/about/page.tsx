import { Cloud, HeartHandshake, MailCheck, ReceiptText, ShieldCheck } from "lucide-react";
import { PublicPageIntro, PublicSite } from "@/components/public-site";

export const metadata = {
  title: "About",
  description:
    "About AV Smartbilling: practical POS billing, automatic Swiggy & Zomato order sync for invoices and reports, and offline/online access for shops.",
};

export default function AboutPage() {
  return (
    <PublicSite>
      <PublicPageIntro
        eyebrow="About us"
        title="Built for dependable everyday billing."
        description="AV Smartbilling helps shop owners handle counter billing, Swiggy and Zomato order invoices, and channel reports with clear workflows across phones, desktops, and the web."
      />
      <section className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: ReceiptText,
              title: "Our product",
              body: "AV Smartbilling includes fast POS billing, products, customers, inventory, invoices, GST reports, discounts, payment tracking, and A4/thermal receipt printing.",
            },
            {
              icon: MailCheck,
              title: "Swiggy & Zomato integration",
              body: "Link your store Gmail once with read-only access to automatically convert Swiggy and Zomato order receipts into itemized invoices and channel-wise sales reports.",
            },
            {
              icon: HeartHandshake,
              title: "Who it serves",
              body: "Designed for independent shops, restaurants, cafés, and growing retailers that want fast daily billing without complex accounting software.",
            },
            {
              icon: Cloud,
              title: "Offline & Online sync",
              body: "Free Starter runs offline forever for counter billing. Paid plans unlock Online Mode, cloud backup, and automated Swiggy/Zomato Gmail sync.",
            },
            {
              icon: ShieldCheck,
              title: "Google Sign-In & security",
              body: "Sign in with Google to activate Free Starter or your purchased plan automatically across devices, backed by signed licenses and server verification.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <article key={title} className="border border-[#dfe3e1] bg-white p-6">
              <span className="grid size-10 place-items-center bg-[#e6f2f0] text-[#057c73]">
                <Icon size={20} />
              </span>
              <h2 className="mt-4 text-xl text-[#1d2024]">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-[#6d716f]">{body}</p>
            </article>
          ))}
        </div>
        <div className="mt-6 border-l-2 border-[#057c73] bg-[#e6f2f0] p-5 text-sm leading-6 text-[#475467]">
          Our goal is straightforward: make daily counter and online-delivery
          billing effortless without forcing shop owners to manually re-enter
          Swiggy or Zomato orders into invoices and reports.
        </div>
      </section>
    </PublicSite>
  );
}

