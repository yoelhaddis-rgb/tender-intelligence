"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = { href: string; label: string };
type NavGroup = { id: string; label: string; items: NavItem[] };

// Sales engineers only need the work list. The other pages are for managers and for the
// people who build and test the tool, so they sit in a separate group (FBB-114).
export const NAV_GROUPS: NavGroup[] = [
  { id: "daily", label: "Daily work", items: [{ href: "/", label: "Tenders" }] },
  {
    id: "managers",
    label: "For managers and builders",
    items: [
      { href: "/evaluation", label: "Evaluation" },
      { href: "/business-case", label: "Business case" },
      { href: "/sources", label: "Sources" },
      { href: "/settings", label: "Settings" },
      { href: "/usage", label: "Usage & costs" },
    ],
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/tenders");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:gap-5 md:overflow-visible md:pb-0">
      {NAV_GROUPS.map((group, index) => (
        <div
          key={group.id}
          role="group"
          aria-labelledby={`nav-group-${group.id}`}
          className={`flex gap-1 md:flex-col ${index > 0 ? "border-l border-white/15 pl-1 md:border-l-0 md:pl-0" : ""}`}
        >
          {/* Visible on desktop; on the small top bar only screen readers announce it. */}
          <p
            id={`nav-group-${group.id}`}
            className="sr-only md:not-sr-only md:px-3 md:pb-1 md:text-[11px] md:font-semibold md:uppercase md:tracking-wider md:text-white/70"
          >
            {group.label}
          </p>
          {group.items.map((item) => {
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
        </div>
      ))}
    </nav>
  );
}
