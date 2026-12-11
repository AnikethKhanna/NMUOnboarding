import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, PageHeader, buttonSecondary } from "@/components/ui";
import { requireUser } from "@/lib/auth/current-user";
import { can } from "@/lib/auth/permissions";
import { getStore } from "@/lib/data";
import { allStates, parseLocation } from "@/lib/domain/location";
import { SITE_TYPES } from "@/lib/domain/types";
import { SiteForm } from "./site-form";

export const metadata: Metadata = { title: "Sites" };

/** Sites (Admins only): the partner locations programs run at, and adding new ones. */
export default async function SitesPage({ searchParams }: PageProps<"/projects/sites">) {
  const user = await requireUser();
  if (!can(user, "admin.manage")) return <Alert tone="error">Only administrators can manage sites.</Alert>;
  const { added, from } = await searchParams;
  const fromNewProject = from === "new-project";
  const store = getStore();
  const [sites, projects] = await Promise.all([store.listSites(), store.listProjects()]);
  const projectCount = new Map<string, number>();
  for (const p of projects) if (p.siteId) projectCount.set(p.siteId, (projectCount.get(p.siteId) ?? 0) + 1);
  const addedSite = sites.find((s) => s.id === added);

  return (
    <>
      <nav className="mb-4 text-sm">
        <Link href={fromNewProject ? "/projects/new" : "/projects"} className="text-brand-700 hover:underline">
          {fromNewProject ? "← Back to new project" : "← Projects"}
        </Link>
      </nav>
      <PageHeader
        title="Sites"
        description="Partner locations where programs run. Each new project is set up at one of these sites."
        actions={
          <Link href="/projects/new" className={buttonSecondary}>
            New project
          </Link>
        }
      />
      <div className="space-y-6">
        {addedSite && <Alert tone="success">Added &ldquo;{addedSite.name}&rdquo;.</Alert>}

        <Card className="p-6">
          <h2 id="add-site" className="text-lg font-semibold text-slate-900">
            Add a site
          </h2>
          <p className="mb-4 mt-1 text-sm text-slate-600">
            {fromNewProject
              ? "After adding it, you'll go back to the new project with this site selected."
              : "It appears in the New Project form and the State/City filters straight away."}
          </p>
          <SiteForm states={allStates()} siteTypes={SITE_TYPES} from={fromNewProject ? "new-project" : undefined} />
        </Card>

        <Card>
          <h2 className="border-b border-slate-200 px-5 py-3 text-lg font-semibold">
            All sites <span className="font-normal text-slate-500">({sites.length})</span>
          </h2>
          {sites.length === 0 ? (
            <p className="p-5 text-sm text-slate-600">No sites yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                  <tr>
                    <th scope="col" className="px-5 py-2 font-semibold">Name</th>
                    <th scope="col" className="px-5 py-2 font-semibold">Location</th>
                    <th scope="col" className="px-5 py-2 font-semibold">Partner organization</th>
                    <th scope="col" className="px-5 py-2 font-semibold">Type</th>
                    <th scope="col" className="px-5 py-2 text-right font-semibold">Projects</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sites.map((s) => {
                    const readable = !s.location || parseLocation(s.location).state;
                    return (
                      <tr key={s.id} className={s.id === added ? "bg-green-50" : undefined}>
                        <th scope="row" className="px-5 py-3 font-medium text-slate-900">{s.name}</th>
                        <td className="px-5 py-3 text-slate-700">
                          {s.location || <span className="text-slate-500">Not set</span>}
                          {!readable && (
                            <span className="block text-xs text-amber-800">No state found: fix it in Airtable as &ldquo;City, ST&rdquo;</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-slate-700">{s.partnerOrganization || "—"}</td>
                        <td className="px-5 py-3 text-slate-700">{s.siteType || "—"}</td>
                        <td className="px-5 py-3 text-right text-slate-700">{projectCount.get(s.id) ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            To rename or remove a site, edit the Sites table in Airtable.
          </p>
        </Card>
      </div>
    </>
  );
}
