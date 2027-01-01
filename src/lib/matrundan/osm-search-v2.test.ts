import { describe, expect, test } from "bun:test";
import { osmCatalogueResponseSchema, osmCatalogueSuggestion } from "./osm-search-v2";
import { mergeHybridPreviewResults } from "./osm-staging-preview";
import type { OsmCatalogueRow } from "./osm-search-v2";
import { cuisinesFromGeoapify } from "./geoapify-normalize";
import { resolvePlaceSymbol } from "./place-symbol";

const row: OsmCatalogueRow = {
  osmType: "node",
  osmId: 123,
  name: "Exempel",
  amenity: "restaurant",
  shop: null,
  cuisine: "italian",
  lat: 59.5,
  lng: 18.5,
  distanceM: null,
  nearestAreaId: "boundary",
  matchingAreaIds: ["boundary"],
  matchConceptId: "cuisine:italian",
  matchPhase: "related",
};
const areas = [
  { id: "boundary", label: "Kommun", searchMode: "boundary" as const },
  { id: "point", label: "Hem", searchMode: "point" as const },
];

describe("OSM H3 response and union presentation", () => {
  test("boundary-only results do not invent a point distance", () => {
    const result = osmCatalogueSuggestion(row, "specialty:pasta", areas);
    expect(result.distanceKm).toBeUndefined();
    expect(result.nearestAreaLabel).toBe("Kommun");
    expect(result.searchEvidence).toEqual({
      intentId: "specialty:pasta",
      kind: "association",
      relatedId: "cuisine:italian",
    });
  });

  test("overlapping results preserve true point distance and all area labels", () => {
    const result = osmCatalogueSuggestion(
      { ...row, distanceM: 250, nearestAreaId: "point", matchingAreaIds: ["boundary", "point"] },
      "specialty:pasta",
      areas,
    );
    expect(result.distanceKm).toBe(0.25);
    expect(result.matchingAreaLabels).toEqual(["Kommun", "Hem"]);
    const merged = mergeHybridPreviewResults(
      [{ ...result, provider: "geoapify", externalId: "geoapify", distanceKm: undefined }],
      [result],
      "",
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].provider).toBe("geoapify");
    expect(merged[0].externalId).toBe("geoapify");
    expect(merged[0].distanceKm).toBe(0.25);
    expect(merged[0].matchingAreaIds).toEqual(["boundary", "point"]);
  });

  test("provider tags use the same product labels without inventing cuisine facts", () => {
    const cuisine = "noodle;ramen;poke;japanese;RAMEN;danish";
    const result = osmCatalogueSuggestion(
      { ...row, cuisine, matchConceptId: "specialty:ramen", matchPhase: "direct" },
      "specialty:ramen",
      areas,
    );
    expect(result.cuisines).toEqual(["Ramen", "Bowl", "Japanskt"]);
    const geoapifyCuisines = cuisinesFromGeoapify({ datasource: { raw: { cuisine } } });
    expect(result.cuisines).toEqual(geoapifyCuisines);
    expect(result.searchEvidence?.kind).toBe("metadata");
    expect(resolvePlaceSymbol(result).motif).toBe("ramen");
    const ramenRow: OsmCatalogueRow = {
      ...row,
      cuisine: "ramen;japanese",
      matchConceptId: "specialty:ramen",
      matchPhase: "direct",
    };
    const ramen = osmCatalogueSuggestion(ramenRow, "specialty:ramen", areas);
    expect(resolvePlaceSymbol(ramen).motif).toBe("ramen");
    const related = osmCatalogueSuggestion(row, "specialty:pasta", areas);
    expect(related.cuisines).toEqual(["Italienskt"]);
    expect(related.cuisines).not.toContain("Pasta");
    expect(related.identity).toBeUndefined();
  });

  test("unknown concept or area and false boundary distances are rejected", () => {
    expect(() => osmCatalogueSuggestion(row, "specialty:ramen", areas)).toThrow();
    expect(() =>
      osmCatalogueSuggestion({ ...row, nearestAreaId: "unknown" }, "specialty:pasta", areas),
    ).toThrow();
    expect(() =>
      osmCatalogueSuggestion({ ...row, distanceM: 10 }, "specialty:pasta", areas),
    ).toThrow();
  });

  test("incomplete page must not be interpreted as a complete search", () => {
    expect(
      osmCatalogueResponseSchema.safeParse({
        status: "ok",
        generation: 1,
        results: [],
        hasMore: true,
        cursor: null,
      }).success,
    ).toBe(false);
    expect(
      osmCatalogueResponseSchema.safeParse({
        status: "not_loaded",
        results: [],
        hasMore: false,
      }).success,
    ).toBe(true);
  });
});
