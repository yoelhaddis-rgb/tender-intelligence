/**
 * The shared online demo is read-only. Nothing a visitor does is saved, and no live AI or TED calls are made.
 * On Vercel this is always on. Set DEMO_READ_ONLY=1 to try it locally.
 */
export function readOnlyDemo(): boolean {
  return !!process.env.VERCEL || process.env.DEMO_READ_ONLY === "1";
}

export const READ_ONLY_MESSAGE =
  "This is a read-only demo. Nothing is saved here. Run the app locally to save decisions or import notices.";
