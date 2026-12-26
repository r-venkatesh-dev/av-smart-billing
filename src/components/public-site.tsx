import type { ReactNode } from "react";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { publicBusiness } from "@/lib/public-business";

const primaryLinks = [
  { href: "/", label: "Home" },
  { href: "/products", label: "Products" },
  { href: "/downloads", label: "Downloads" },
  { href: "/plans", label: "Plans" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

const policyLinks = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/refund-policy", label: "Refunds" },
];

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-[#dfe3e1] bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-5 px-4 py-3 sm:flex-nowrap sm:px-6 lg:px-8">
        <Link
          href="/"
          className="focus-ring flex shrink-0 items-center gap-2.5"
        >
          <BrandLogo size={36} />
          <span>
            <strong className="block text-sm font-bold leading-4 text-[#1d2024]">
              AV Smartbilling
            </strong>
            <small className="text-[9px] font-semibold uppercase tracking-[.14em] text-[#6d716f]">
              POS · Invoices · Delivery Sync
            </small>
          </span>
        </Link>
        <nav
          aria-label="Public navigation"
          className="order-3 mt-2.5 flex w-full items-center gap-6 overflow-x-auto border-t border-[#edf0ef] pt-2 text-xs font-semibold text-[#475467] sm:order-none sm:ml-8 sm:mt-0 sm:w-auto sm:border-0 sm:pt-0"
        >
          {primaryLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="focus-ring shrink-0 py-1 transition-colors hover:text-[#057c73]"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2.5">
          <Link
            href="/login"
            className="focus-ring inline-flex items-center gap-1.5 rounded-sm border border-[#dfe3e1] bg-white px-3 py-2 text-[11px] font-semibold text-[#26272a] transition hover:border-[#057c73] hover:text-[#057c73]"
          >
            <LockKeyhole size={13} className="text-[#057c73]" />
            <span>Sign in</span>
          </Link>
          <Link
            href="/subscribe"
            className="focus-ring rounded-sm bg-[#057c73] px-4 py-2 text-[11px] font-bold uppercase tracking-[.08em] text-white transition hover:bg-[#035f58]"
          >
            Get Started
          </Link>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-[#dfe3e1] bg-white">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-5 px-4 py-6 text-xs text-[#6d716f] sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <strong className="text-sm text-[#1d2024]">
            {publicBusiness.legalName}
          </strong>
          <span>·</span>
          <span>
            © 2026 · Android POS, Desktop Software &amp; Swiggy/Zomato Billing Sync
          </span>
        </div>
        <nav
          aria-label="Legal information"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 font-medium"
        >
          {primaryLinks.slice(1).map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="transition-colors hover:text-[#057c73]"
            >
              {link.label}
            </Link>
          ))}
          <span className="hidden text-[#dfe3e1] sm:inline">|</span>
          {policyLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="transition-colors hover:text-[#057c73]"
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/contact"
            className="transition-colors hover:text-[#057c73]"
          >
            Support
          </Link>
          <Link
            href="/login"
            className="font-semibold text-[#057c73] hover:underline"
          >
            Client login
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export function PublicSite({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#f7f8f7]">
      <PublicHeader />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}

export function PublicPageIntro({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <header className="border-b border-[#dfe3e1] bg-white">
      <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#057c73]">
          {eyebrow}
        </p>
        <h1 className="mt-2 max-w-3xl text-3xl tracking-[-.035em] text-[#1d2024] sm:text-4xl">
          {title}
        </h1>
        <p className="mt-2.5 max-w-3xl text-sm leading-6 text-[#6d716f] sm:text-base">
          {description}
        </p>
      </div>
    </header>
  );
}

export function LegalPage({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <PublicSite>
      <PublicPageIntro
        eyebrow={`Effective ${publicBusiness.policyEffectiveDate}`}
        title={title}
        description={description}
      />
      <article className="mx-auto max-w-[1400px] space-y-5 px-4 py-7 text-sm leading-6 text-[#475467] sm:px-6 sm:py-9 lg:px-8">
        {children}
      </article>
    </PublicSite>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="border border-[#dfe3e1] bg-white p-5">
      <h2 className="text-xl text-[#26272a]">{title}</h2>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  );
}

export function PublicContactDetails() {
  const configured =
    publicBusiness.supportEmail ||
    publicBusiness.supportPhone ||
    publicBusiness.address;
  return (
    <div className="space-y-1 text-sm leading-6 text-[#475467]">
      <p>
        <strong>Business:</strong> {publicBusiness.legalName}
      </p>
      {publicBusiness.supportEmail ? (
        <p>
          <strong>Email:</strong>{" "}
          <a
            className="text-[#057c73] underline"
            href={`mailto:${publicBusiness.supportEmail}`}
          >
            {publicBusiness.supportEmail}
          </a>
        </p>
      ) : null}
      {publicBusiness.supportPhone ? (
        <p>
          <strong>Phone:</strong>{" "}
          <a
            className="text-[#057c73] underline"
            href={`tel:${publicBusiness.supportPhone}`}
          >
            {publicBusiness.supportPhone}
          </a>
        </p>
      ) : null}
      {publicBusiness.address ? (
        <p className="whitespace-pre-line">
          <strong>Address:</strong> {publicBusiness.address}
        </p>
      ) : null}
      <p>
        <strong>Website:</strong>{" "}
        <a className="text-[#057c73] underline" href={publicBusiness.website}>
          {publicBusiness.website}
        </a>
      </p>
      {!configured ? (
        <p className="mt-2 border-l-2 border-amber-500 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          For support, contact the AV Smartbilling representative who supplied
          your application. Verified public contact details will appear here
          when configured.
        </p>
      ) : null}
    </div>
  );
}
