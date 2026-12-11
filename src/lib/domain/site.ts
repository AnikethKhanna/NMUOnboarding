/**
 * Validating a new site. City and State are entered separately and saved to
 * the Sites table's single "Location" field as "City, ST", the format the
 * State/City filters read (see location.ts).
 */
import { stateCode } from "./location";
import { SITE_TYPES, type NewSiteInput } from "./types";

export interface SiteFormValues {
  name: string;
  city: string;
  state: string;
  partnerOrganization: string;
  siteType: string;
}

export type SiteFieldErrors = Partial<Record<keyof SiteFormValues, string>>;

export function validateSite(
  values: SiteFormValues,
  existingNames: string[],
): { input: NewSiteInput; fieldErrors?: undefined } | { input?: undefined; fieldErrors: SiteFieldErrors } {
  const name = values.name.trim().replace(/\s+/g, " ");
  const city = values.city.trim().replace(/\s+/g, " ");
  const state = stateCode(values.state);
  const partnerOrganization = values.partnerOrganization.trim();
  const siteType = values.siteType.trim();
  const fieldErrors: SiteFieldErrors = {};

  if (!name) fieldErrors.name = "Give the site a name.";
  else if (name.length > 100) fieldErrors.name = "Keep the name under 100 characters.";
  else if (existingNames.some((n) => n.trim().toLowerCase() === name.toLowerCase()))
    fieldErrors.name = "A site with this name already exists.";
  if (!city) fieldErrors.city = "Enter the city.";
  else if (city.length > 80) fieldErrors.city = "Keep the city under 80 characters.";
  else if (city.includes(",")) fieldErrors.city = "Enter just the city, without the state.";
  if (!state) fieldErrors.state = "Choose a state.";
  if (partnerOrganization.length > 200) fieldErrors.partnerOrganization = "Keep this under 200 characters.";
  if (siteType && !(SITE_TYPES as readonly string[]).includes(siteType)) fieldErrors.siteType = "Choose a site type from the list.";

  if (Object.keys(fieldErrors).length) return { fieldErrors };
  return { input: { name, location: `${city}, ${state}`, partnerOrganization, siteType } };
}
