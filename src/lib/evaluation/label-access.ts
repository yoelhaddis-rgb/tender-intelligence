import "server-only";

export function evaluationLabelingEnabled(): boolean {
  return !process.env.VERCEL && process.env.LOCAL_EVAL_LABELING === "1";
}
