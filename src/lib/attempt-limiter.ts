/**
 * Best-effort failed-attempt counter held in this server instance's memory.
 *
 * On Vercel there can be several instances and they restart, so this is NOT a
 * global rate limit and must not be relied on as one. It only slows down
 * trivial guessing against a single instance. The real protection is a long,
 * random access code (enforced in getHostedDemoConfig) and the AI provider's
 * own free-tier quota, which is a hard ceiling on use.
 */
export function createAttemptLimiter(options: {
  maxFailures: number;
  windowMs: number;
  maxKeys?: number;
}) {
  const { maxFailures, windowMs, maxKeys = 1000 } = options;
  const entries = new Map<string, { count: number; resetAt: number }>();

  const live = (key: string, now: number) => {
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (entry.resetAt <= now) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  };

  return {
    isBlocked(key: string, now: number = Date.now()): boolean {
      return (live(key, now)?.count ?? 0) >= maxFailures;
    },
    recordFailure(key: string, now: number = Date.now()): void {
      const entry = live(key, now);
      if (entry) {
        entry.count += 1;
        return;
      }
      if (entries.size >= maxKeys) {
        for (const [k, v] of entries) if (v.resetAt <= now) entries.delete(k);
        if (entries.size >= maxKeys) entries.delete(entries.keys().next().value as string);
      }
      entries.set(key, { count: 1, resetAt: now + windowMs });
    },
    reset(key: string): void {
      entries.delete(key);
    },
  };
}
