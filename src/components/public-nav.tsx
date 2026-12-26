"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface PublicNavItem {
  href: string;
  label: string;
}

export function PublicNav({ links }: { links: readonly PublicNavItem[] }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Public navigation"
      className="order-3 mt-2.5 flex w-full items-center gap-6 overflow-x-auto border-t border-[#edf0ef] pt-2 text-xs font-semibold text-[#475467] sm:order-none sm:ml-8 sm:mt-0 sm:w-auto sm:border-0 sm:pt-0"
    >
      {links.map((link) => {
        const active =
          link.href === "/"
            ? pathname === "/"
            : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`focus-ring shrink-0 border-b-2 py-1 transition-colors ${
              active
                ? "border-[#057c73] text-[#057c73]"
                : "border-transparent hover:text-[#057c73]"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
