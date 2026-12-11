"use client"; // Error boundaries must be Client Components

/**
 * Last-resort error page, used if the root layout itself fails (OWASP A10).
 * Shows no technical details; the reference code matches the server log.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <html lang="en">
      <body
        style={{ fontFamily: "system-ui, sans-serif", padding: "3rem 1rem", textAlign: "center", color: "#14171F" }}
      >
        <title>Something went wrong · NMU Onboarding</title>
        <h1 style={{ fontSize: "1.25rem" }}>Something went wrong</h1>
        <p>Please try again. If it keeps happening, tell an administrator{digest ? ` (reference: ${digest})` : ""}.</p>
        <button type="button" onClick={() => retry()} style={{ marginTop: "1rem", padding: "0.5rem 1rem" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
