/**
 * Content Security Policy (OWASP A05 Injection / A02 Misconfiguration).
 *
 * Built per request by src/proxy.ts with a fresh random nonce. Only scripts
 * that carry the nonce (Next.js adds it to its own scripts automatically) can
 * run, so injected <script> tags or event-handler attributes are blocked even
 * if some text ever slipped past React's escaping.
 *
 * Kept free of Node-only imports: it runs in the proxy.
 */

export interface CspOptions {
  nonce: string;
  /** `next dev` needs 'unsafe-eval' for React's debugging features */
  isDev: boolean;
  /** Only ask browsers to upgrade http→https when the site itself is served over https */
  isHttps: boolean;
}

export function buildCsp({ nonce, isDev, isHttps }: CspOptions): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'strict-dynamic': scripts loaded by a nonce'd script are trusted; host allow-lists are ignored.
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDev ? ["'unsafe-eval'"] : [])],
    // React renders some style="" attributes (e.g. progress bars). Nonces can't cover attributes,
    // so inline styles stay allowed; styles can't run code.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    // Server actions and page data are fetched from this site only.
    "connect-src": ["'self'", ...(isDev ? ["ws:", "wss:"] : [])],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    // Forms post to this site; Google is allowed because some flows redirect there after a submit.
    "form-action": ["'self'", "https://accounts.google.com"],
    // Nobody may put this site in a frame (clickjacking).
    "frame-ancestors": ["'none'"],
    "frame-src": ["'none'"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (isHttps) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

/** 128-bit random nonce, base64. Uses Web Crypto so it works in the proxy runtime. */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}
