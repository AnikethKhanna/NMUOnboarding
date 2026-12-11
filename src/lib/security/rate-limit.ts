/**
 * Small in-memory rate limiter (OWASP A06 Insecure Design / A07 Authentication).
 *
 * Fixed window per key (e.g. "demo-sign-in:<ip>"). On Vercel each server
 * instance keeps its own counts, so this slows down guessing rather than being
 * a hard global limit. Combined with long random passwords, that's enough here.
 * For a hard limit, also turn on Vercel's Firewall rate limiting (see
 * docs/security-owasp-top-10.md).
 */

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the window resets (when blocked) */
  retryAfterSeconds: number;
}

export class RateLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  /** Count one attempt for `key` and say whether it is within the limit. */
  hit(key: string, now = Date.now()): RateLimitResult {
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (this.buckets.size >= this.maxKeys) this.prune(now);
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count++;
    const allowed = bucket.count <= this.limit;
    return { allowed, retryAfterSeconds: allowed ? 0 : Math.ceil((bucket.resetAt - now) / 1000) };
  }

  /** Forget a key (e.g. after a successful sign-in). */
  reset(key: string) {
    this.buckets.delete(key);
  }

  private prune(now: number) {
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
    // Still full of live keys: drop the oldest half rather than grow without bound.
    if (this.buckets.size >= this.maxKeys) {
      const keys = [...this.buckets.keys()].slice(0, Math.floor(this.maxKeys / 2));
      for (const k of keys) this.buckets.delete(k);
    }
  }
}

const g = globalThis as unknown as { __nmuSignInLimiter?: RateLimiter };
/** Shared limiter for password-style sign-in attempts: 10 per 15 minutes per IP address. */
export const signInLimiter = (g.__nmuSignInLimiter ??= new RateLimiter(10, 15 * 60 * 1000));
