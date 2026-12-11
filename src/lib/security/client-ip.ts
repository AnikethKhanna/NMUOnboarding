import "server-only";
import { headers } from "next/headers";

/**
 * The visitor's IP address, for rate limiting and security logs.
 * On Vercel, x-real-ip / x-forwarded-for are set by Vercel's edge (a client
 * can't spoof the first value). Elsewhere, put the app behind a proxy that sets them.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return ipFromHeaders(h);
}

export function ipFromHeaders(h: { get(name: string): string | null }): string {
  return h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
