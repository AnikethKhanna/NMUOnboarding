import { describe, expect, it } from "vitest";
import { cityKey, locationOptions, matchesLocation, parseLocation, stateCode } from "@/lib/domain/location";

describe("parseLocation", () => {
  it.each<[string, { city: string; state: string }]>([
    ["Seattle, WA", { city: "Seattle", state: "WA" }],
    ["Tacoma, Washington", { city: "Tacoma", state: "WA" }],
    ["  seattle ,  wa  ", { city: "seattle", state: "WA" }],
    ["Seattle, WA 98105", { city: "Seattle", state: "WA" }],
    ["UW Pool, Seattle, WA", { city: "Seattle", state: "WA" }],
    ["Seattle WA", { city: "Seattle", state: "WA" }],
    ["Kansas City Missouri", { city: "Kansas City", state: "MO" }],
    ["Spokane, New York", { city: "Spokane", state: "NY" }],
    ["Washington, DC", { city: "Washington", state: "DC" }],
    ["Oregon", { city: "", state: "OR" }],
    ["Main campus", { city: "Main campus", state: "" }],
    ["", { city: "", state: "" }],
  ])("%s", (raw, expected) => {
    expect(parseLocation(raw)).toEqual(expected);
  });
});

describe("filter helpers", () => {
  it("only accepts real state codes or names", () => {
    expect([stateCode("wa"), stateCode("Washington"), stateCode("all"), stateCode("XX")]).toEqual(["WA", "WA", "", ""]);
  });

  it("keeps same-named cities in different states apart", () => {
    const portlandOR = { city: "Portland", state: "OR" };
    const portlandME = { city: "Portland", state: "ME" };
    expect(cityKey(portlandOR)).toBe("Portland, OR");
    expect(matchesLocation(portlandOR, { state: "all", city: "Portland, OR" })).toBe(true);
    expect(matchesLocation(portlandME, { state: "all", city: "Portland, OR" })).toBe(false);
  });

  it("excludes programs without a location once a location filter is set", () => {
    expect(matchesLocation(undefined, { state: "all", city: "all" })).toBe(true);
    expect(matchesLocation(undefined, { state: "WA", city: "all" })).toBe(false);
  });

  it("lists states, and only the chosen state's cities", () => {
    const locs = [
      { city: "Seattle", state: "WA" },
      { city: "Tacoma", state: "WA" },
      { city: "Portland", state: "OR" },
      { city: "Seattle", state: "WA" },
      undefined,
    ];
    const all = locationOptions(locs, "all");
    expect(all.state.map((o) => o.value)).toEqual(["all", "OR", "WA"]);
    expect(all.state[2].label).toBe("Washington (WA)");
    expect(all.city.map((o) => o.value)).toEqual(["all", "Portland, OR", "Seattle, WA", "Tacoma, WA"]);
    expect(locationOptions(locs, "WA").city.map((o) => o.value)).toEqual(["all", "Seattle, WA", "Tacoma, WA"]);
  });
});
