import type { Metadata } from "next";
import Script from "next/script";
import { GlobalInputRules } from "@/components/form-inputs";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "AV Smartbilling", template: "%s | AV Smartbilling" },
  description: "Configurable, offline-first billing and license management.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <GlobalInputRules />
        {children}
        <Script
          src="https://www.googletagmanager.com/gtm.js?id=GTM-TF3L5KWX"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
          `}
        </Script>
      </body>
    </html>
  );
}
