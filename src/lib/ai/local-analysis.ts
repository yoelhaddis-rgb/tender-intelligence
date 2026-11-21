import "server-only";
import { headers } from "next/headers";
import { readOnlyDemo } from "@/lib/demo";

/** The web UI can replay recordings. Live provider calls are available through the local CLI. */
export async function localAnalysisEnabled() {
  if (process.env.APP_MODE && process.env.APP_MODE !== "recorded") return false;
  if (readOnlyDemo() || (process.env.NODE_ENV !== "development" && process.env.LOCAL_TENDER_ANALYSIS !== "1")) {
    return false;
  }
  const host = (await headers()).get("host") ?? "";
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
}
