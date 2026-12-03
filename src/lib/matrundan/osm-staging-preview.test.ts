import { describe, expect, test } from "bun:test";
import {
  createOsmSelectionGuard,
  isHiddenOsmAlias,
  mergeOsmPreviewPages,
  mergeHybridPreviewResults,
  osmSearchEvidenceLabel,
  resolveOsmSelectionIfCurrent,
  retainHybridPreviewOrder,
  osmPreviewKey,
} from "./osm-staging-preview";
import {
  isOsmCatalogueFilter,
  osmCatalogueSuggestion,
  type OsmCatalogueRow,
} from "./osm-search-v2";
import { MAIN_SEARCH_CONCEPTS } from "./search-catalogue";

const row: OsmCatalogueRow = {
  osmType: "way",
  osmId: 123,
  name: "Exempel",
  amenity: "restaurant",
  shop: null,
  cuisine: "italian;pasta",
  lat: 59.33,
  lng: 18.06,
  distanceM: 622,
  nearestAreaId: "a",
  matchingAreaIds: ["a"],
  matchConceptId: "specialty:pasta",
  matchPhase: "direct",
};
const areas = [{ id: "a", label: "Stockholm", searchMode: "point" as const }];
const suggest = (overrides: Partial<OsmCatalogueRow> = {}) =>
  osmCatalogueSuggestion({ ...row, ...overrides }, "specialty:pasta", areas);

describe("staging: hybrid OSM search (#512)", () => {
  test("den verkliga kataloggrinden omfattar samtliga huvudval", () => {
    expect(MAIN_SEARCH_CONCEPTS).toHaveLength(38);
    for (const concept of MAIN_SEARCH_CONCEPTS) expect(isOsmCatalogueFilter(concept.id)).toBe(true);
    expect(isOsmCatalogueFilter("unknown")).toBe(false);
  });

  test("OSM-identiteten inkluderar objektstyp, aldrig fuzzy-namn", () => {
    expect(osmPreviewKey(row)).toBe("way:123");
    expect(osmPreviewKey({ osmType: "node", osmId: 123 })).toBe("node:123");
    const direct = suggest();
    const related = suggest({ matchPhase: "related", matchConceptId: "cuisine:italian" });
    expect(direct.provider).toBe("openstreetmap");
    expect(direct.distanceKm).toBeCloseTo(0.622);
    expect(direct.searchEvidence?.kind).toBe("metadata");
    expect(related.searchEvidence?.kind).toBe("association");
    expect(related.searchEvidence?.relatedId).toBe("cuisine:italian");
    expect(related.canonical).toBeUndefined();
    expect(related.identity).toBeUndefined();
    expect(direct.searchIdentityKey).toBe("osm:way:123");
    expect(mergeOsmPreviewPages([direct], [related])).toEqual([direct]);
  });

  test("exakt källa kan dedupliceras men Geoapifys verifieringsväg bevaras", () => {
    const osm = suggest();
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
    expect(mergeHybridPreviewResults([geoapify], [suggest({ osmId: 124 })], "")).toHaveLength(2);
  });

  test("namnlösa OSM-objekt visas inte utan en namngiven providerträff", () => {
    const osm = suggest({ name: "" });
    expect(mergeHybridPreviewResults([], [osm], "")).toEqual([]);
    expect(mergeHybridPreviewResults([], [{ ...osm, name: "  " }], "")).toEqual([]);
    const geo = { ...osm, name: "Verifierat namn", provider: "geoapify", externalId: "geo-id" };
    expect(mergeHybridPreviewResults([geo], [osm], "")).toHaveLength(1);
    expect(mergeHybridPreviewResults([geo], [osm], "")[0].name).toBe("Verifierat namn");
  });

  test("Visa fler bevarar visade raders ordning även när nya kandidater rankas högre", () => {
    const first = suggest({ osmId: 1, name: "Först", distanceM: 2000 });
    const second = suggest({ osmId: 2, name: "Sedan", distanceM: 1000 });
    const incoming = mergeHybridPreviewResults([], [first, second], "");
    expect(incoming[0].externalId).toBe("way:2");
    expect(retainHybridPreviewOrder([first], incoming).map((item) => item.externalId)).toEqual([
      "way:1",
      "way:2",
    ]);
    expect(retainHybridPreviewOrder([first], [])).toEqual([]);
  });

  test("olika OSM-typer med samma namn/id förblir separata träffar", () => {
    expect(mergeOsmPreviewPages([suggest()], [suggest({ osmType: "node" })])).toHaveLength(2);
  });

  test("relaterad sökträff använder det faktiska katalogbegreppet", () => {
    const sushi = osmCatalogueSuggestion(
      {
        ...row,
        cuisine: "sushi",
        matchConceptId: "specialty:sushi",
        matchPhase: "related",
      },
      "cuisine:japanese",
      areas,
    );
    expect(osmSearchEvidenceLabel(sushi)).toBe("Möjlig koppling: Sushi (inte verifierad meny)");
    expect(osmSearchEvidenceLabel(suggest())).toBe("Direkt taggat i OSM (inte verifierad meny)");
  });
});

describe("verified OSM selection visibility", () => {
  const osm = suggest();
  const confirmed = { ...osm, provider: "geoapify", externalId: "verified-hidden" };

  test("en fristående OSM-träff kontrolleras mot dolt verifierat Places-ID", async () => {
    expect(mergeHybridPreviewResults([], [osm], "")).toEqual([osm]);
    const hiddenKeys = new Set(["geoapify:verified-hidden"]);
    const guard = createOsmSelectionGuard();
    const attempt = guard.begin();
    const result = await resolveOsmSelectionIfCurrent(
      async () => confirmed,
      async (row) => hiddenKeys.has(row.provider + ":" + row.externalId),
      () => guard.isCurrent(attempt),
    );
    expect(result).toEqual({ confirmed, hidden: true });
    const aliases = { "osm:way:123": "geoapify:verified-hidden" };
    expect(isHiddenOsmAlias(osm, aliases, hiddenKeys)).toBe(true);
    expect(isHiddenOsmAlias(suggest({ osmType: "node" }), aliases, hiddenKeys)).toBe(false);
    expect(isHiddenOsmAlias(osm, aliases, new Set())).toBe(false);
  });

  test("ett gammalt svar ignoreras efter A → B → A även utan ett nytt val", async () => {
    const guard = createOsmSelectionGuard();
    const attempt = guard.begin();
    let finish!: (value: typeof confirmed) => void;
    const response = new Promise<typeof confirmed>((resolve) => {
      finish = resolve;
    });
    let checked = false;
    const pending = resolveOsmSelectionIfCurrent(
      () => response,
      async () => {
        checked = true;
        return false;
      },
      () => guard.isCurrent(attempt),
    );
    guard.invalidate();
    guard.invalidate();
    finish(confirmed);
    expect(await pending).toBeNull();
    expect(checked).toBe(false);
  });

  test("stängning under kontroll av gruppens döljningar stoppar det gamla valet", async () => {
    const guard = createOsmSelectionGuard();
    const attempt = guard.begin();
    let finish!: (value: boolean) => void;
    const hiddenCheck = new Promise<boolean>((resolve) => {
      finish = resolve;
    });
    const pending = resolveOsmSelectionIfCurrent(
      async () => confirmed,
      () => hiddenCheck,
      () => guard.isCurrent(attempt),
    );
    await Promise.resolve();
    guard.invalidate();
    finish(false);
    expect(await pending).toBeNull();
    const next = guard.begin();
    expect(guard.isCurrent(attempt)).toBe(false);
    expect(guard.isCurrent(next)).toBe(true);
  });
});
