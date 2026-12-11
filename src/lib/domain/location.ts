/**
 * City/state for filtering, read from a Site's free-text "Location" field
 * (e.g. "Seattle, WA" or "Tacoma, Washington"). Airtable has no separate city
 * and state columns, so this is a best-effort parse: anything it can't read
 * keeps the whole text as the city and leaves the state blank.
 */

export interface Location {
  /** e.g. "Seattle"; "" when unknown */
  city: string;
  /** Two-letter code, e.g. "WA"; "" when unknown */
  state: string;
}

const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky",
  LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
  OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
  SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
  VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
};
const CODE_BY_NAME = new Map(Object.entries(STATES).map(([code, name]) => [name.toLowerCase(), code]));

/** "WA", "wa", "Washington" or "Wash." style input → "WA"; "" if it isn't a US state. */
export function stateCode(text: string): string {
  const t = text.trim().replace(/\.$/, "");
  if (/^[A-Za-z]{2}$/.test(t) && STATES[t.toUpperCase()]) return t.toUpperCase();
  return CODE_BY_NAME.get(t.toLowerCase()) ?? "";
}

/** Every state (plus DC and Puerto Rico), by name, for a State dropdown. */
export function allStates(): { code: string; name: string }[] {
  return Object.entries(STATES)
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function stateName(code: string): string {
  return STATES[code] ?? code;
}

/**
 * "Seattle, WA" / "Seattle, Washington" / "Seattle, WA 98105" / "Seattle WA" → { city: "Seattle", state: "WA" }.
 * With more commas ("UW Pool, Seattle, WA") the last two parts are used.
 */
export function parseLocation(raw: string): Location {
  const text = raw.trim().replace(/\s+/g, " ");
  if (!text) return { city: "", state: "" };
  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    // Allow a ZIP code after the state: "WA 98105".
    const state = stateCode(parts[parts.length - 1].replace(/\s+\d{5}(-\d{4})?$/, ""));
    if (state) return { city: parts[parts.length - 2], state };
  }
  // No comma: "Seattle WA" or "Seattle Washington" / "Portland New York" style endings.
  const words = text.split(" ");
  for (const n of [2, 1]) {
    if (words.length > n) {
      const state = stateCode(words.slice(-n).join(" "));
      if (state) return { city: words.slice(0, -n).join(" "), state };
    }
  }
  // Just a state ("Washington"), or text we can't split: keep it as the city.
  const state = stateCode(text);
  return state ? { city: "", state } : { city: text, state: "" };
}

/** Value used by the City filter: the city with its state, so "Portland, OR" and "Portland, ME" stay apart. */
export function cityKey(loc: Location): string {
  return loc.state ? `${loc.city}, ${loc.state}` : loc.city;
}

export interface LocationFilter {
  /** state code or "all" */
  state: string;
  /** cityKey or "all" */
  city: string;
}

export function matchesLocation(loc: Location | undefined, f: LocationFilter): boolean {
  if (f.state !== "all" && loc?.state !== f.state) return false;
  if (f.city !== "all" && (!loc?.city || cityKey(loc) !== f.city)) return false;
  return true;
}

/** Dropdown options for the State and City filters, from the locations actually in view. */
export function locationOptions(locations: (Location | undefined)[], selectedState: string) {
  const known = locations.filter((l): l is Location => !!l && (!!l.city || !!l.state));
  const states = [...new Set(known.map((l) => l.state).filter(Boolean))].sort();
  const cities = [
    ...new Set(
      known.filter((l) => l.city && (selectedState === "all" || l.state === selectedState)).map(cityKey),
    ),
  ].sort((a, b) => a.localeCompare(b));
  return {
    state: [{ value: "all", label: "All states" }, ...states.map((s) => ({ value: s, label: `${stateName(s)} (${s})` }))],
    city: [{ value: "all", label: "All cities" }, ...cities.map((c) => ({ value: c, label: c }))],
  };
}
