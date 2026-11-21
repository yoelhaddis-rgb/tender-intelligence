import Link from "next/link";

export default function NotFound() {
  return (
    <div>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-ink-2">We could not find this page or tender.</p>
      <Link href="/" className="mt-4 inline-block font-semibold text-teal-deep underline">
        Back to all tenders
      </Link>
    </div>
  );
}
