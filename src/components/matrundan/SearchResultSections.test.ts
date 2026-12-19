import { describe, expect, test } from "bun:test";

import type { PlaceSuggestion } from "@/lib/matrundan/places-provider";
import * as presentation from "./SearchResultSections";

const { resultLocationContextFor, searchResultAssociationHint } = presentation;

function suggestion(overrides: Partial<PlaceSuggestion> = {}): PlaceSuggestion {
  return {
    externalId: "place-1",
    name: "Testställe",
    category: "restaurang",
    address: "Testgatan 1",
    city: "Stockholm",
    ...overrides,
  };
}

describe("resultLocationContextFor", () => {
  test("upprepar inte en ensam utgångspunkt efter avståndet", () => {
    const result = suggestion({
      area: "Södermalm",
      distanceKm: 0.8,
      nearestAreaLabel: "Folksam huset",
    });

    expect(resultLocationContextFor(result, false)).toBe("Södermalm · Stockholm · ~0,8 km");
  });

  test("visar närmaste utgångspunkt när flera är aktiva", () => {
    const result = suggestion({
      area: "Södermalm",
      distanceKm: 0.8,
      nearestAreaLabel: "Folksam huset",
    });

    const location = resultLocationContextFor(result, true);
    expect(location).toBe("Södermalm · Stockholm · ~0,8 km · närmast Folksam huset");
  });

  test("dubblerar inte närmaste utgångspunkt om den redan är platsens ort", () => {
    const result = suggestion({
      distanceKm: 0.8,
      nearestAreaLabel: "Stockholm",
    });

    expect(resultLocationContextFor(result, true)).toBe("Stockholm · ~0,8 km");
  });

  test("avrundar beräknade avstånd utan att ändra sökträffens precision", () => {
    const result = suggestion({ distanceKm: 1.897634528791 });

    expect(resultLocationContextFor(result, false)).toBe("Stockholm · ~1,9 km");
    expect(result.distanceKm).toBe(1.897634528791);
    const rounded = suggestion({ distanceKm: 2 });
    expect(resultLocationContextFor(rounded, false)).toBe("Stockholm · ~2 km");
  });

  test("behåller sökområdeskontext för områdessökning utan avstånd", () => {
    const result = suggestion({
      city: "Gustavsberg",
      nearestAreaLabel: "Värmdö kommun",
    });

    expect(resultLocationContextFor(result, false)).toBe("Gustavsberg · Värmdö kommun");
  });
});

describe("gemensam sökträffspresentation", () => {
  test("saknade platsuppgifter lämnar varken ensam avgränsare eller tom rad", () => {
    const osm = suggestion({ provider: "openstreetmap", city: "", address: "" });
    expect(resultLocationContextFor(osm, false)).toBe("");
    expect(resultLocationContextFor({ ...osm, distanceKm: 1.3 }, false)).toBe("~1,3 km");
    const boundary = { ...osm, nearestAreaLabel: "Värmdö kommun" };
    const district = suggestion({ city: "", area: "Södermalm" });
    expect(resultLocationContextFor(boundary, false)).toBe("Värmdö kommun");
    expect(resultLocationContextFor(district, false)).toBe("Södermalm");
  });

  test("direkt och indirekt relevans presenteras lika oavsett källa", () => {
    for (const provider of ["openstreetmap", "geoapify"] as const) {
      const result = suggestion({ provider });
      expect(searchResultAssociationHint(result)).toBeUndefined();
      const direct: PlaceSuggestion = {
        ...result,
        searchEvidence: { intentId: "specialty:ramen", kind: "metadata" },
      };
      const related: PlaceSuggestion = {
        ...result,
        searchEvidence: {
          intentId: "specialty:ramen",
          kind: "association",
          relatedId: "cuisine:japanese",
        },
      };
      expect(searchResultAssociationHint(direct)).toBeUndefined();
      expect(searchResultAssociationHint(related)).toBe("Kan passa din sökning");
    }
  });
});
