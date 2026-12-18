import { describe, expect, test } from "bun:test";
import {
  actionableSliceIndex,
  countActionableSuggestions,
  mergePlaceSearchPages,
  rankNewPlaceSearchPage,
  selectMapCandidates,
} from "./place-search-pagination";
import type { PlaceSuggestion } from "./places-provider";

function suggestion(overrides: Partial<PlaceSuggestion> & { externalId: string }): PlaceSuggestion {
  return {
    name: "Ställe",
    category: "restaurang",
    address: "Gatan 1",
    city: "Stockholm",
    provider: "geoapify",
    ...overrides,
  };
}

describe("mergePlaceSearchPages", () => {
  test("uppdaterar identitetsversion även när avståndet är oförändrat", () => {
    const identity = {
      providerPlaceId: "a",
      providerVersion: "a".repeat(32),
      knownPlace: null,
      candidates: [],
      reviewRequired: false,
      identityConflict: false,
    };
    const refreshed = { ...identity, providerVersion: "b".repeat(32), reviewRequired: true };
    const merged = mergePlaceSearchPages(
      [suggestion({ externalId: "a", distanceKm: 1, identity })],
      [suggestion({ externalId: "a", distanceKm: 1, identity: refreshed })],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].identity).toEqual(refreshed);
  });
  test("blandar inte identitetsversioner från olika Places-ID med samma OSM-objekt", () => {
    const identity = {
      providerPlaceId: "a",
      providerVersion: "a".repeat(32),
      knownPlace: null,
      candidates: [],
      reviewRequired: false,
      identityConflict: false,
    };
    const first = suggestion({
      externalId: "a",
      searchIdentityKey: "osm:way:123",
      distanceKm: 1,
      identity,
      searchEvidence: { intentId: "specialty:pasta", kind: "association" },
    });
    const second = suggestion({
      externalId: "b",
      searchIdentityKey: "osm:way:123",
      distanceKm: 1,
      identity: { ...identity, providerPlaceId: "b", providerVersion: "b".repeat(32) },
      searchEvidence: { intentId: "specialty:pasta", kind: "metadata" },
    });
    const [sameDistance] = mergePlaceSearchPages([first], [second]);
    expect(sameDistance.externalId).toBe("a");
    expect(sameDistance.identity).toEqual(identity);
    expect(sameDistance.searchEvidence).toEqual(second.searchEvidence);
    const [closer] = mergePlaceSearchPages([first], [{ ...second, distanceKm: 0.5 }]);
    expect(closer.externalId).toBe("b");
    expect(closer.identity).toEqual(second.identity);
  });

  test("bevarar ordningen på redan visade träffar exakt", () => {
    const merged = mergePlaceSearchPages(
      [
        suggestion({ externalId: "a", name: "Alfa", distanceKm: 5 }),
        suggestion({ externalId: "b", name: "Beta", distanceKm: 2 }),
      ],
      [suggestion({ externalId: "c", name: "Åsa", distanceKm: 1 })],
    );

    expect(merged.map((row) => row.externalId)).toEqual(["a", "b", "c"]);
  });

  test("lägger nya träffar sist i inkommande ordning", () => {
    const merged = mergePlaceSearchPages(
      [suggestion({ externalId: "a", distanceKm: 9 })],
      [
        suggestion({ externalId: "z", name: "Zeta", distanceKm: 1 }),
        suggestion({ externalId: "y", name: "Ypsilon", distanceKm: 8 }),
      ],
    );

    expect(merged.map((row) => row.externalId)).toEqual(["a", "z", "y"]);
  });

  test("dubbletter uppdaterar metadata på samma position", () => {
    const merged = mergePlaceSearchPages(
      [
        suggestion({ externalId: "a", distanceKm: 4, nearestAreaLabel: "Stockholm" }),
        suggestion({ externalId: "b", distanceKm: 6 }),
      ],
      [
        suggestion({ externalId: "b", distanceKm: 6 }),
        suggestion({ externalId: "a", distanceKm: 1.2, nearestAreaLabel: "Stavsnäs" }),
        suggestion({ externalId: "c", distanceKm: 3 }),
      ],
    );

    expect(merged.map((row) => row.externalId)).toEqual(["a", "b", "c"]);
    expect(merged[0].distanceKm).toBe(1.2);
    expect(merged[0].nearestAreaLabel).toBe("Stavsnäs");
  });

  test("deduplicerar på provider och externalId", () => {
    const merged = mergePlaceSearchPages(
      [suggestion({ externalId: "a", distanceKm: 1 })],
      [
        suggestion({ externalId: "a", distanceKm: 1 }),
        suggestion({ externalId: "a", provider: "demo", distanceKm: 1 }),
      ],
    );

    expect(merged).toHaveLength(2);
  });

  test("behåller befintligt avstånd när nya saknar avstånd", () => {
    const merged = mergePlaceSearchPages(
      [suggestion({ externalId: "a", distanceKm: 3, nearestAreaLabel: "Stockholm" })],
      [suggestion({ externalId: "a" })],
    );

    expect(merged[0].distanceKm).toBe(3);
    expect(merged[0].nearestAreaLabel).toBe("Stockholm");
  });

  test("slår ihop matchingAreaLabels utan dubletter", () => {
    const merged = mergePlaceSearchPages(
      [
        suggestion({
          externalId: "a",
          distanceKm: 3,
          matchingAreaLabels: ["Stockholm", "Nacka"],
        }),
      ],
      [
        suggestion({
          externalId: "a",
          distanceKm: 1,
          matchingAreaLabels: ["Nacka", "Stavsnäs"],
        }),
      ],
    );

    expect(merged[0].matchingAreaLabels).toEqual(["Stockholm", "Nacka", "Stavsnäs"]);
  });
});

describe("relevanta inkommande träffar (#491)", () => {
  test("ett exakt kanoniskt namn går före en svag extern namnmatch", () => {
    const rows = rankNewPlaceSearchPage(
      [
        suggestion({ externalId: "map", kind: "provider", name: "Månbageriet", distanceKm: 0.5 }),
        suggestion({
          externalId: "local",
          kind: "canonical",
          name: "Månbageriet i Haga",
          distanceKm: 0.6,
        }),
        suggestion({
          externalId: "exact",
          kind: "canonical",
          name: "Månbageriet Haga",
          distanceKm: 0.6,
        }),
      ],
      "Månbageriet Haga",
    );
    expect(rows.map((r) => r.externalId)).toEqual(["exact", "map", "local"]);
  });

  test("en extern kartträff vinner en likvärdig intern kandidat", () => {
    const rows = rankNewPlaceSearchPage(
      [
        suggestion({ externalId: "canonical", kind: "canonical", name: "Sushi", distanceKm: 0.32 }),
        suggestion({ externalId: "provider", kind: "provider", name: "Sushi", distanceKm: 0.3 }),
      ],
      "Sushi",
    );
    expect(rows.map((r) => r.externalId)).toEqual(["provider", "canonical"]);
  });

  test("områdesträffar visas före stödjande namnträffar utanför", () => {
    const rows = rankNewPlaceSearchPage(
      [
        suggestion({ externalId: "far", name: "Precis", searchAreaGroup: "name-outside" }),
        suggestion({ externalId: "within", name: "Precis restaurang" }),
      ],
      "Precis",
    );
    expect(rows.map((r) => r.externalId)).toEqual(["within", "far"]);
  });

  test("nya sidor omkastar inte redan synliga träffar", () => {
    const previous = [
      suggestion({ externalId: "first", name: "Kvarterskrogen" }),
      suggestion({ externalId: "second", name: "Restaurang" }),
    ];
    const incoming = rankNewPlaceSearchPage(
      [
        suggestion({ externalId: "internal", name: "Precis", kind: "canonical" }),
        suggestion({ externalId: "external", name: "Precis", kind: "provider" }),
      ],
      "Precis",
    );
    expect(mergePlaceSearchPages(previous, incoming).map((r) => r.externalId)).toEqual([
      "first",
      "second",
      "external",
      "internal",
    ]);
  });
});

describe("handlingsbara sidor", () => {
  const list = [
    suggestion({ externalId: "a" }),
    suggestion({ externalId: "b" }),
    suggestion({ externalId: "c" }),
    suggestion({ externalId: "d" }),
  ];
  const isActionable = (s: PlaceSuggestion) => s.externalId !== "b";

  test("räknar bara handlingsbara träffar", () => {
    expect(countActionableSuggestions(list, isActionable)).toBe(3);
    expect(countActionableSuggestions(list, () => false)).toBe(0);
  });

  test("klipper listan där målet handlingsbara träffar nås", () => {
    expect(actionableSliceIndex(list, isActionable, 1)).toBe(1);
    expect(actionableSliceIndex(list, isActionable, 2)).toBe(3);
    expect(actionableSliceIndex(list, isActionable, 3)).toBe(4);
  });

  test("returnerar hela listan när målet inte kan nås", () => {
    expect(actionableSliceIndex(list, isActionable, 20)).toBe(list.length);
    expect(actionableSliceIndex([], isActionable, 20)).toBe(0);
    expect(actionableSliceIndex(list, isActionable, 0)).toBe(0);
  });
});

describe("kartpool per sökområde", () => {
  test("flera områden får representation och högst 100 kandidater var", () => {
    const source = [
      ...Array.from({ length: 140 }, (_, i) =>
        suggestion({ externalId: "a-" + i, nearestAreaId: "a" }),
      ),
      ...Array.from({ length: 60 }, (_, i) =>
        suggestion({ externalId: "b-" + i, nearestAreaId: "b" }),
      ),
    ];
    const selected = selectMapCandidates(source, ["a", "b"]);
    expect(selected).toHaveLength(160);
    expect(selected.slice(0, 4).map((row) => row.nearestAreaId)).toEqual(["a", "b", "a", "b"]);
    expect(selected.filter((row) => row.nearestAreaId === "a")).toHaveLength(100);
    expect(selected.filter((row) => row.nearestAreaId === "b")).toHaveLength(60);
    expect(source[0].externalId).toBe("a-0");
  });
  test("legacy results without area IDs are retained", () => {
    expect(selectMapCandidates([suggestion({ externalId: "legacy" })], ["a"])).toHaveLength(1);
  });
  test("synliga listträffar bevaras efter paginering över områdesgränsen", () => {
    const source = Array.from({ length: 140 }, (_, i) =>
      suggestion({ externalId: "a-" + i, nearestAreaId: "a", lat: 59.33, lng: 18.06 }),
    );
    const firstPage = new Set(source.slice(0, 20).map((row) => row.externalId));
    expect(selectMapCandidates(source, ["a"], firstPage)).toHaveLength(100);
    const laterPage = new Set(source.slice(0, 120).map((row) => row.externalId));
    const selected = selectMapCandidates(source, ["a"], laterPage);
    expect(selected).toHaveLength(120);
    expect(new Set(selected.map((row) => row.externalId))).toEqual(laterPage);
  });

  test("synliga träffar har företräde över totalgränsen, utan att återinföra filtrerade rader", () => {
    const source = Array.from({ length: 240 }, (_, i) =>
      suggestion({ externalId: "a-" + i, nearestAreaId: "a", lat: 59.33, lng: 18.06 }),
    );
    const visible = new Set([...source.slice(0, 220).map((row) => row.externalId), "filtered"]);
    const selected = selectMapCandidates(source, ["a"], visible);
    expect(selected).toHaveLength(220);
    expect(selected.map((row) => row.externalId)).toEqual(
      source.slice(0, 220).map((row) => row.externalId),
    );
  });

  test("områdesbalans och legacy-träffar bevaras när listans första sida prioriteras", () => {
    const source = [
      ...Array.from({ length: 140 }, (_, i) =>
        suggestion({ externalId: "a-" + i, nearestAreaId: "a", lat: 59.33, lng: 18.06 }),
      ),
      ...Array.from({ length: 140 }, (_, i) =>
        suggestion({ externalId: "b-" + i, nearestAreaId: "b", lat: 59.34, lng: 18.07 }),
      ),
      suggestion({ externalId: "legacy", lat: 59.35, lng: 18.08 }),
    ];
    const visible = new Set(["a-139", "legacy", "b-139"]);
    const selected = selectMapCandidates(source, ["a", "b"], visible);
    const ids = selected.map((row) => row.externalId);
    expect(ids).toEqual(expect.arrayContaining([...visible]));
    expect(new Set(ids).size).toBe(200);
    expect(selected.filter((row) => row.nearestAreaId === "a")).toHaveLength(100);
    expect(selected.filter((row) => row.nearestAreaId === "b")).toHaveLength(99);
  });
});
