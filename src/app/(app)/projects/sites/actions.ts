"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthorizationError, requirePermission } from "@/lib/auth/current-user";
import { getStore } from "@/lib/data";
import { validateSite, type SiteFieldErrors } from "@/lib/domain/site";
import { logSecurityEvent } from "@/lib/security/audit-log";

export interface SiteFormState {
  error?: string;
  fieldErrors?: SiteFieldErrors;
}

/** Add a site (Admins only). Every value is re-validated here; the browser is not trusted. */
export async function createSite(_prev: SiteFormState, formData: FormData): Promise<SiteFormState> {
  const field = (k: string) => String(formData.get(k) ?? "");
  const fromNewProject = field("from") === "new-project";
  let siteId: string;
  try {
    const user = await requirePermission("admin.manage");
    const store = getStore();
    const existing = await store.listSites();
    const result = validateSite(
      {
        name: field("name"),
        city: field("city"),
        state: field("state"),
        partnerOrganization: field("partnerOrganization"),
        siteType: field("siteType"),
      },
      existing.map((s) => s.name),
    );
    if (result.fieldErrors) return { fieldErrors: result.fieldErrors };
    siteId = (await store.createSite(result.input)).id;
    logSecurityEvent("admin.site_created", { userId: user.id, target: siteId });
  } catch (err) {
    if (err instanceof AuthorizationError) return { error: err.message };
    console.error("createSite failed:", err instanceof Error ? err.message : "unknown error");
    return { error: "Couldn't add the site. Check the Airtable Sites table and try again." };
  }
  revalidatePath("/projects", "layout");
  // Back to the New Project form with the site already chosen, or to the list.
  redirect(fromNewProject ? `/projects/new?site=${encodeURIComponent(siteId)}` : `/projects/sites?added=${encodeURIComponent(siteId)}`);
}
