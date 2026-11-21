import "server-only";
import { readOnlyDemo } from "@/lib/demo";

export function evaluationLabelingEnabled(): boolean {
  return !readOnlyDemo() && process.env.LOCAL_EVAL_LABELING === "1";
}
