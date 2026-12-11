"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { Card, buttonPrimary, buttonSecondary } from "@/components/ui";

/**
 * Friendly error page for signed-in screens (OWASP A10).
 * Never shows the error's message or stack: only a reference code that matches
 * the server log entry, so staff can report it without exposing internals.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      <h1 className="text-lg font-semibold text-slate-900">Something went wrong</h1>
      <p className="mt-2 text-sm text-slate-600">
        Nothing was changed. Please try again. If it keeps happening, tell an administrator
        {digest ? (
          <>
            {" "}
            and give them this reference: <code className="font-mono">{digest}</code>
          </>
        ) : null}
        .
      </p>
      <div className="mt-5 flex justify-center gap-3">
        <button type="button" onClick={() => retry()} className={buttonPrimary}>
          Try again
        </button>
        <Link href="/my-tasks" className={buttonSecondary}>
          Go to My Tasks
        </Link>
      </div>
    </Card>
  );
}
