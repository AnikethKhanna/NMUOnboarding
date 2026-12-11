import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/lib/data/memory-store";
import { parseLocation } from "@/lib/domain/location";
import { validateSite, type SiteFormValues } from "@/lib/domain/site";

const values = (over: Partial<SiteFormValues> = {}): SiteFormValues => ({
  name: "Lakeside Pool", city: "Tacoma", state: "WA", partnerOrganization: "", siteType: "", ...over,
});

describe("validateSite", () => {
  it("saves the location as 'City, ST', which the filters can read back", () => {
    const { input } = validateSite(values({ name: "  Lakeside   Pool ", city: " Tacoma ", state: "wa", siteType: "YMCA" }), []);
    expect(input).toEqual({ name: "Lakeside Pool", location: "Tacoma, WA", partnerOrganization: "", siteType: "YMCA" });
    expect(parseLocation(input!.location)).toEqual({ city: "Tacoma", state: "WA" });
  });

  it.each<[string, Partial<SiteFormValues>, string]>([
    ["missing name", { name: " " }, "name"],
    ["duplicate name (any case)", { name: "sample university pool" }, "name"],
    ["missing city", { city: "" }, "city"],
    ["state typed into the city", { city: "Tacoma, WA" }, "city"],
    ["missing state", { state: "" }, "state"],
    ["made-up state", { state: "ZZ" }, "state"],
    ["site type not in Airtable's list", { siteType: "Lake" }, "siteType"],
  ])("rejects %s", (_name, over, field) => {
    const result = validateSite(values(over), ["Sample University Pool"]);
    expect(result.input).toBeUndefined();
    expect(Object.keys(result.fieldErrors ?? {})).toContain(field);
  });
});

describe("MemoryStore.createSite", () => {
  it("adds the site to the list, sorted by name", async () => {
    const store = new MemoryStore(undefined, false);
    const before = (await store.listSites()).length;
    const site = await store.createSite({ name: "AAA Lake", location: "Boise, ID", partnerOrganization: "", siteType: "Other" });
    const sites = await store.listSites();
    expect(sites).toHaveLength(before + 1);
    expect(sites[0]).toEqual(site);
  });
});
