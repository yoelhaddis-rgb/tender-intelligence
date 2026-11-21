/**
 * Fake e2e test data may only be written when BOTH are true:
 * EVAL_TEST_MODE=1 and DATABASE_URL points to a file ending in "e2e.db".
 */
export function testSeedAllowed(env: Record<string, string | undefined>): { ok: true } | { ok: false; reason: string } {
  if (env.EVAL_TEST_MODE !== "1") return { ok: false, reason: "EVAL_TEST_MODE is not 1." };
  const url = (env.DATABASE_URL ?? "").trim();
  if (!/(^|[/:\\])e2e\.db$/.test(url)) return { ok: false, reason: `DATABASE_URL does not end in "e2e.db".` };
  return { ok: true };
}
