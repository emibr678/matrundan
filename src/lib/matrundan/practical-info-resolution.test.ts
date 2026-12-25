import { describe, expect, test } from "bun:test";

import { parseOpeningHours } from "./opening-hours";
import {
  practicalSourceLabel,
  resolvePracticalInfo,
  sameOpeningHours,
  type PracticalInfoResolutionInput,
} from "./practical-info-resolution";

const providerHours = parseOpeningHours("Mo-Fr 11:00-21:00")!;
const sharedHours = parseOpeningHours("Mo-Su 10:00-22:00")!;
const groupHours = parseOpeningHours("Mo-Su 12:00-14:00")!;

function input(
  overrides: Partial<PracticalInfoResolutionInput> = {},
): PracticalInfoResolutionInput {
  return {
    group: {
      website: null,
      openingHours: null,
      websiteUpdatedAt: null,
      openingHoursUpdatedAt: null,
    },
    shared: { website: null, openingHours: null },
    provider: null,
    placeWebsite: null,
    hasExternalSource: true,
    ...overrides,
  };
}

describe("resolvePracticalInfo", () => {
  test("gruppens egen uppgift går först, och kartans värde finns kvar som reserv", () => {
    const resolved = resolvePracticalInfo(
      input({
        group: {
          website: "https://egen.se/",
          openingHours: groupHours,
          websiteUpdatedAt: "2026-12-01",
          openingHoursUpdatedAt: "2026-12-01",
        },
        provider: {
          website: "https://osm.se/",
          openingHours: providerHours,
          fetchedAt: "2026-12-19T00:00:00Z",
        },
      }),
    );
    expect(resolved.website).toMatchObject({
      value: "https://egen.se/",
      kind: "group",
      mapValue: "https://osm.se/",
    });
    expect(resolved.openingHours.kind).toBe("group");
    expect(practicalSourceLabel(resolved.website)).toBe("Gruppens uppgift");
  });

  test("det en medlem har lagt in går före kartan, även innan någon har bekräftat det", () => {
    const resolved = resolvePracticalInfo(
      input({
        provider: {
          website: "https://osm.se/",
          openingHours: providerHours,
          fetchedAt: "2026-12-19T00:00:00Z",
        },
        shared: {
          website: { value: "https://matrundan.se/", enteredAt: "2026-11-01" },
          openingHours: null,
        },
      }),
    );
    expect(resolved.website).toMatchObject({
      value: "https://matrundan.se/",
      kind: "shared",
      mapValue: "https://osm.se/",
    });
    expect(resolved.openingHours).toMatchObject({ value: providerHours, kind: "provider" });
  });

  test("en gammal gemensam uppgift försvinner inte av sig själv", () => {
    const resolved = resolvePracticalInfo(
      input({
        provider: { website: null, openingHours: null, fetchedAt: "2026-12-19T00:00:00Z" },
        shared: {
          website: null,
          openingHours: { value: sharedHours, enteredAt: "2024-11-15T00:00:00Z" },
        },
      }),
    );
    expect(resolved.openingHours.kind).toBe("shared");
    expect(practicalSourceLabel(resolved.openingHours)).toBe("Angivet i Matrundan · nov 2024");
  });

  test("ett värde som källan tappat ser aldrig nyss kontrollerat ut", () => {
    const resolved = resolvePracticalInfo(
      input({
        provider: {
          website: null,
          openingHours: providerHours,
          fetchedAt: "2026-12-19T00:00:00Z",
          openingHoursVerifiedAt: "2026-08-02T00:00:00Z",
          openingHoursMissingSince: "2026-12-10T00:00:00Z",
        },
      }),
    );
    expect(resolved.openingHours.missingFromSource).toBe(true);
    expect(resolved.openingHours.date).toBe("2026-08-02T00:00:00Z");
    expect(practicalSourceLabel(resolved.openingHours)).toBe(
      "Enligt OpenStreetMap · senast bekräftad aug 2026",
    );
  });

  test("källans egna kontrolldatum väger tyngst för öppettider", () => {
    const resolved = resolvePracticalInfo(
      input({
        provider: {
          website: null,
          openingHours: providerHours,
          fetchedAt: "2026-12-19T00:00:00Z",
          openingHoursVerifiedAt: "2026-12-19T00:00:00Z",
          openingHoursCheckDate: "2026-03-04",
        },
      }),
    );
    expect(practicalSourceLabel(resolved.openingHours)).toBe(
      "Enligt OpenStreetMap · bekräftad mars 2026",
    );
  });

  test("manuellt ställe utan källa märks inte som OpenStreetMap", () => {
    const resolved = resolvePracticalInfo(
      input({ placeWebsite: "https://manuell.se/", hasExternalSource: false }),
    );
    expect(resolved.website).toMatchObject({ value: "https://manuell.se/", kind: "place" });
    expect(practicalSourceLabel(resolved.website)).toBeNull();
  });

  test("hela veckoschemat jämförs, inte bara dagens tider", () => {
    expect(sameOpeningHours(providerHours, parseOpeningHours("Mo-Fr 11:00-21:00"))).toBe(true);
    expect(
      sameOpeningHours(providerHours, parseOpeningHours("Mo-Fr 11:00-21:00; Sa 12:00-14:00")),
    ).toBe(false);
  });

  test("hämtat skiljs från bekräftat i källan", () => {
    const resolved = resolvePracticalInfo(
      input({
        provider: {
          website: "https://osm.se/",
          openingHours: providerHours,
          fetchedAt: "2026-12-19T00:00:00Z",
          websiteVerifiedAt: "2026-12-19T00:00:00Z",
          openingHoursVerifiedAt: "2026-12-19T00:00:00Z",
        },
      }),
    );
    expect(practicalSourceLabel(resolved.openingHours)).toBe(
      "Enligt OpenStreetMap · hämtad dec 2026",
    );
    expect(practicalSourceLabel(resolved.website)).toBe("Enligt OpenStreetMap · hämtad dec 2026");
  });

  test("en webbplats utan kontrolldatum märks inte som OpenStreetMap", () => {
    const resolved = resolvePracticalInfo(
      input({ placeWebsite: "https://karta.se/", hasExternalSource: true }),
    );
    expect(practicalSourceLabel(resolved.website)).toBe("Från kartdata");
  });
});
