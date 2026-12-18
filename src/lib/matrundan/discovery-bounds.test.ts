import { describe, expect, test } from "bun:test";
import { bufferBounds, containsBounds, type MapBounds } from "./discovery-bounds";
import { osmCatalogueSuggestion } from "./osm-search-v2";
import { osmSearchCriteria } from "./osm-search-catalogue";
import { mergeHybridPreviewResults } from "./osm-staging-preview";
describe("Geografisk sökkarta", () => {
  test("små rörelser ryms i marginalen men utzoomning kräver nytt utsnitt", () => {
    const view: MapBounds = [18, 59, 19, 60];
    const buffer = bufferBounds(view);
    expect(containsBounds(buffer, [18.1, 59, 19.1, 60])).toBe(true);
    expect(containsBounds(buffer, [17, 58, 20, 61])).toBe(false);
    expect(bufferBounds([-180, -90, 180, 90])).toEqual([-180, -90, 180, 90]);
  });
  test("kartans bläddring är explicit och okända filter ger inte alla träffar", () => {
    expect(osmSearchCriteria("map:all", "direct")[0].amenities).toContain("restaurant");
    expect(osmSearchCriteria("unsupported", "direct")).toEqual([]);
    expect(osmSearchCriteria("map:all", "related")).toEqual([]);
  });
  test("ett objekt i två kommuner visas en gång med båda områdena och utan puntradie", () => {
    const row = osmCatalogueSuggestion(
      {
        osmType: "node",
        osmId: 42,
        name: "Test",
        amenity: "restaurant",
        shop: null,
        cuisine: null,
        lat: 59,
        lng: 18,
        distanceM: null,
        nearestAreaId: "a",
        matchingAreaIds: ["a", "b"],
        matchConceptId: "map:all",
        matchPhase: "direct",
      },
      "map:all",
      [
        { id: "a", label: "Nacka", searchMode: "boundary" },
        { id: "b", label: "Värmdö", searchMode: "boundary" },
      ],
    );
    expect(row.distanceKm).toBeUndefined();
    expect(row.matchingAreaLabels).toEqual(["Nacka", "Värmdö"]);
    expect(mergeHybridPreviewResults([row], [row], "")).toHaveLength(1);
  });
});
