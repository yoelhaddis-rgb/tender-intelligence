"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Tenders" },
  { href: "/evaluation", label: "Evaluation" },
  { href: "/business-case", label: "Business case" },
  { href: "/sources", label: "Sources" },
  { href: "/settings", label: "Settings" },
  { href: "/usage", label: "Usage & costs" },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/tenders");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:overflow-visible md:pb-0">
      {ITEMS.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap rounded-[4px] px-3 py-2 text-sm hover:bg-white/10 hover:text-white focus-visible:outline-white ${
              active ? "bg-white/10 font-semibold text-white shadow-[inset_2px_0_0_var(--teal)]" : "text-white/80"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
