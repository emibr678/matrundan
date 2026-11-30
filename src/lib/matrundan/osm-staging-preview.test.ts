import { describe, expect, test } from "bun:test";
import {
  isOsmPreviewFilter,
  mergeOsmPreviewPages,
  mergeHybridPreviewResults,
  retainHybridPreviewOrder,
  osmConceptCuisineTokens,
  osmPreviewKey,
  osmPreviewSuggestion,
  osmPreviewTokens,
  type OsmPreviewRow,
} from "./osm-staging-preview";

const row: OsmPreviewRow = {
  osmType: "way",
  osmId: 123,
  name: "Exempel",
  amenity: "restaurant",
  cuisine: "italian;pasta",
  lat: 59.33,
  lng: 18.06,
  distanceM: 622,
};

describe("staging: OSM som skrivskyddad sökkälla (#512)", () => {
  test("endast tre uttryckligen provade filter tillåts", () => {
    expect(isOsmPreviewFilter("specialty:pasta")).toBe(true);
    expect(isOsmPreviewFilter("specialty:ramen")).toBe(true);
    expect(isOsmPreviewFilter("search:asiatiskt")).toBe(true);
    expect(isOsmPreviewFilter("specialty:falafel")).toBe(false);
    expect(osmPreviewTokens("specialty:pasta", "direct")).toEqual(["pasta"]);
    expect(osmPreviewTokens("specialty:pasta", "related")).toContain("italian");
    expect(osmPreviewTokens("specialty:ramen", "direct")).toEqual(["ramen"]);
    expect(osmPreviewTokens("specialty:ramen", "related")).toEqual([]);
    expect(osmPreviewTokens("search:asiatiskt", "direct")).toContain("japanese");
  });

  test("OSM-mappningen utgår från Matrundans gemensamma katalog", () => {
    expect(osmConceptCuisineTokens("cuisine:italian", "direct")).toContain("italian");
    expect(osmConceptCuisineTokens("specialty:pasta", "related")).toContain("italian");
    expect(osmConceptCuisineTokens("search:asiatiskt", "direct")).toContain("japanese");
    expect(osmConceptCuisineTokens("category:café", "direct")).toEqual([]);
  });

  test("OSM-identiteten inkluderar objektstyp, aldrig fuzzy-namn", () => {
    expect(osmPreviewKey(row)).toBe("way:123");
    expect(osmPreviewKey({ osmType: "node", osmId: 123 })).toBe("node:123");
    const direct = osmPreviewSuggestion(row, "specialty:pasta", "direct", "a", "Stockholm");
    const related = osmPreviewSuggestion(row, "specialty:pasta", "related", "a", "Stockholm");
    expect(direct.provider).toBe("openstreetmap");
    expect(direct.distanceKm).toBeCloseTo(0.622);
    expect(direct.searchEvidence?.kind).toBe("metadata");
    expect(related.searchEvidence?.kind).toBe("association");
    expect(related.searchEvidence?.relatedId).toBe("cuisine:italian");
    const unmatched = osmPreviewSuggestion(
      { ...row, cuisine: "pasta" },
      "specialty:pasta",
      "related",
      "a",
      "Stockholm",
    );
    expect(unmatched.searchEvidence).toBeUndefined();
    expect(related.canonical).toBeUndefined();
    expect(related.identity).toBeUndefined();
    expect(direct.searchIdentityKey).toBe("osm:way:123");
    expect(mergeOsmPreviewPages([direct], [related])).toEqual([direct]);
  });

  test("exakt källa kan dedupliceras men Geoapifys verifieringsväg bevaras", () => {
    const osm = osmPreviewSuggestion(row, "specialty:pasta", "direct", "a", "Stockholm");
    const geoapify = {
      ...osm,
      externalId: "geoapify-id",
      provider: "geoapify",
      searchEvidence: { intentId: "specialty:pasta", kind: "association" as const },
      identity: {
        providerPlaceId: "geoapify-id",
        providerVersion: "",
        knownPlace: null,
        candidates: [],
        reviewRequired: true,
        identityConflict: false,
      },
    };
    const merged = mergeHybridPreviewResults([geoapify], [osm], "");
    expect(merged).toHaveLength(1);
    expect(merged[0].provider).toBe("geoapify");
    expect(merged[0].identity).toEqual(geoapify.identity);
    expect(merged[0].searchEvidence?.kind).toBe("metadata");
    const other = osmPreviewSuggestion(
      { ...row, osmId: 124 },
      "specialty:pasta",
      "direct",
      "a",
      "Stockholm",
    );
    expect(mergeHybridPreviewResults([geoapify], [other], "")).toHaveLength(2);
  });

  test("namnlösa OSM-objekt visas inte utan en namngiven providerträff", () => {
    const osm = osmPreviewSuggestion(
      { ...row, name: "" },
      "specialty:pasta",
      "direct",
      "a",
      "Stockholm",
    );
    expect(mergeHybridPreviewResults([], [osm], "")).toEqual([]);
    expect(mergeHybridPreviewResults([], [{ ...osm, name: "  " }], "")).toEqual([]);
    const geo = { ...osm, name: "Verifierat namn", provider: "geoapify", externalId: "geo-id" };
    expect(mergeHybridPreviewResults([geo], [osm], "")).toHaveLength(1);
    expect(mergeHybridPreviewResults([geo], [osm], "")[0].name).toBe("Verifierat namn");
  });

  test("Visa fler bevarar visade raders ordning även när nya kandidater rankas högre", () => {
    const first = osmPreviewSuggestion(
      { ...row, osmId: 1, name: "Först", distanceM: 2000 },
      "specialty:pasta",
      "direct",
      "a",
      "Stockholm",
    );
    const second = osmPreviewSuggestion(
      { ...row, osmId: 2, name: "Sedan", distanceM: 1000 },
      "specialty:pasta",
      "direct",
      "a",
      "Stockholm",
    );
    const incoming = mergeHybridPreviewResults([], [first, second], "");
    expect(incoming[0].externalId).toBe("way:2");
    expect(retainHybridPreviewOrder([first], incoming).map((item) => item.externalId)).toEqual([
      "way:1",
      "way:2",
    ]);
    expect(retainHybridPreviewOrder([first], [])).toEqual([]);
  });

  test("olika OSM-typer med samma namn/id förblir separata träffar", () => {
    const way = osmPreviewSuggestion(row, "specialty:pasta", "direct", "a", "Stockholm");
    const node = osmPreviewSuggestion(
      { ...row, osmType: "node" },
      "specialty:pasta",
      "related",
      "a",
      "Stockholm",
    );
    expect(mergeOsmPreviewPages([way], [node])).toHaveLength(2);
  });
});
