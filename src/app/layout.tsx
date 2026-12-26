import type { Metadata } from "next";
import { Suspense } from "react";
import Script from "next/script";
import { GlobalInputRules } from "@/components/form-inputs";
import { NavigationFeedback } from "@/components/navigation-feedback";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://avsmartbilling.in"),
  title: { default: "AV Smartbilling", template: "%s | AV Smartbilling" },
  description: "POS billing, thermal invoices, inventory, channel reports, and automatic Swiggy & Zomato order sync for shops.",
  verification: {
    google: "D_GZrD7im37Tge6Qd1DIiKFJYXRjDYQmrHXOj9giQ4o",
  },
  openGraph: {
    title: "AV Smartbilling",
    description: "POS billing, thermal invoices, channel reports, and automatic Swiggy & Zomato order sync for shops.",
    images: [{ url: "/app-logo.png", width: 1254, height: 1254, alt: "AV Smartbilling" }],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-TF3L5KWX"
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
          />
        </noscript>
        <GlobalInputRules />
        <Suspense fallback={null}>
          <NavigationFeedback />
        </Suspense>
        {children}
        <Script id="google-tag-manager" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
          `}
        </Script>
        <Script
          src="https://www.googletagmanager.com/gtm.js?id=GTM-TF3L5KWX"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
