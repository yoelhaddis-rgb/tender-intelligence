import Link from "next/link";
import { ModeBadge } from "./ModeBadge";
import { NavLinks } from "./NavLinks";
import { Wordmark } from "./Wordmark";

/** Left sidebar on desktop, top bar on small screens. */
export function Sidebar() {
  return (
    // The outer element stretches with the page (so full-page screenshots show an unbroken
    // sidebar); the inner element stays in view while scrolling.
    <header className="bg-ink text-white md:w-[200px] md:shrink-0 md:self-stretch">
      <div className="md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className="px-4 py-3 md:px-5 md:py-6">
          <Link href="/" className="inline-block focus-visible:outline-white" aria-label="Tender Intelligence, home">
            <Wordmark />
          </Link>
        </div>
        <NavLinks />
        <div className="px-4 pb-3 pt-1 md:p-4">
          <ModeBadge />
        </div>
      </div>
    </header>
  );
}
