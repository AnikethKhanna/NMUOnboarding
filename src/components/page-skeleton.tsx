import { Card } from "@/components/ui";

/**
 * Placeholder shown by loading.tsx files while a page's Airtable data loads,
 * so a click gives immediate feedback instead of an unresponsive pause.
 */
export function PageSkeleton() {
  const bar = "rounded bg-slate-200 motion-safe:animate-pulse";
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true">
        <div className="mb-6">
          <div className={`h-7 w-56 ${bar}`} />
          <div className={`mt-2 h-4 w-80 max-w-full ${bar}`} />
        </div>
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i} className="p-4">
              <div className={`h-4 w-20 ${bar}`} />
              <div className={`mt-3 h-7 w-12 ${bar}`} />
            </Card>
          ))}
        </div>
        <Card className="divide-y divide-slate-100">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 p-4">
              <div className="flex-1">
                <div className={`h-4 w-2/3 ${bar}`} />
                <div className={`mt-2 h-3 w-1/3 ${bar}`} />
              </div>
              <div className={`h-6 w-24 ${bar}`} />
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
