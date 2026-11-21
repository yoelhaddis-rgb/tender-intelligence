import type { Metadata } from "next";
import { Noto_Sans, Noto_Serif } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Sidebar } from "@/components/Sidebar";
import { readOnlyDemo } from "@/lib/demo";
import "./globals.css";

const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
});

const notoSerif = Noto_Serif({
  variable: "--font-noto-serif",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "600"],
});

export const metadata: Metadata = {
  title: "Tender Intelligence",
  description:
    "Find the tenders worth reviewing. Independent student prototype, not affiliated with or endorsed by Wilo.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${notoSans.variable} ${notoSerif.variable} h-full antialiased`}>
      <body className="min-h-full">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-[4px] focus:bg-surface focus:px-3 focus:py-2"
        >
          Skip to main content
        </a>
        <div className="flex min-h-screen flex-col md:flex-row">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            {readOnlyDemo() && (
              <p role="note" className="border-b border-amber-text bg-amber-bg px-4 py-2 text-sm text-amber-text md:px-8">
                <strong>Read-only demo.</strong> Real public TED notices, some with saved AI results. Synthetic examples are marked. Nothing you do here is saved, and no live AI calls are made.
              </p>
            )}
            <main id="main" className="flex-1 px-4 py-6 md:px-8 md:py-8">
              {children}
            </main>
            <Footer />
          </div>
        </div>
      </body>
    </html>
  );
}
