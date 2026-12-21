import { describe, expect, test } from "bun:test";

import { parseOpeningHours } from "./opening-hours";
import {
  groupOpeningHoursLookStale,
  practicalSourceLabel,
  resolvePracticalInfo,
  sameOpeningHours,
  type PracticalInfoResolutionInput,
} from "./practical-info-resolution";

const NOW = new Date("2026-12-20T12:00:00.000Z");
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
    now: NOW,
    ...overrides,
  };
}

describe("resolvePracticalInfo", () => {
  test("gruppens eget val går först och visar vad som gäller utan det", () => {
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
      fallback: "https://osm.se/",
      fallbackKind: "provider",
    });
    expect(resolved.openingHours.kind).toBe("group");
    expect(practicalSourceLabel(resolved.website)).toBe("Gruppens uppgift");
  });

  test("bekräftad gemensam uppgift går före leverantören, obekräftad efter", () => {
    const provider = {
      website: "https://osm.se/",
      openingHours: providerHours,
      fetchedAt: "2026-12-19T00:00:00Z",
    };
    const confirmed = resolvePracticalInfo(
      input({
        provider,
        shared: {
          website: { value: "https://matrundan.se/", enteredAt: "2026-11-01", confirmed: true },
          openingHours: null,
        },
      }),
    );
    expect(confirmed.website).toMatchObject({ value: "https://matrundan.se/", kind: "shared" });

    const unconfirmed = resolvePracticalInfo(
      input({
        provider,
        shared: {
          website: { value: "https://matrundan.se/", enteredAt: "2026-11-01", confirmed: false },
          openingHours: null,
        },
      }),
    );
    expect(unconfirmed.website).toMatchObject({ value: "https://osm.se/", kind: "provider" });
  });

  test("gemensam uppgift fyller i när leverantören saknar värdet, men inte efter utgång", () => {
    const valid = resolvePracticalInfo(
      input({
        provider: { website: null, openingHours: null, fetchedAt: "2026-12-19T00:00:00Z" },
        shared: {
          website: null,
          openingHours: {
            value: sharedHours,
            enteredAt: "2026-11-15T00:00:00Z",
            expiresAt: "2027-05-15T00:00:00Z",
            confirmed: false,
          },
        },
      }),
    );
    expect(valid.openingHours.kind).toBe("shared");
    expect(practicalSourceLabel(valid.openingHours)).toBe("Angivet i Matrundan · nov 2026");

    const expired = resolvePracticalInfo(
      input({
        shared: {
          website: null,
          openingHours: {
            value: sharedHours,
            enteredAt: "2026-05-01T00:00:00Z",
            expiresAt: "2026-11-01T00:00:00Z",
            confirmed: false,
          },
        },
      }),
    );
    expect(expired.openingHours).toMatchObject({ value: null, kind: "none" });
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

  test("gruppens gamla öppettider får en lugn fråga, utan att skrivas över", () => {
    const old = resolvePracticalInfo(
      input({
        group: {
          website: null,
          openingHours: groupHours,
          websiteUpdatedAt: null,
          openingHoursUpdatedAt: "2026-04-01T00:00:00Z",
        },
      }),
    );
    expect(groupOpeningHoursLookStale(old.openingHours, NOW)).toBe(true);
    expect(old.openingHours.value).toEqual(groupHours);
    const fresh = resolvePracticalInfo(
      input({
        group: {
          website: null,
          openingHours: groupHours,
          websiteUpdatedAt: null,
          openingHoursUpdatedAt: "2026-12-01T00:00:00Z",
        },
      }),
    );
    expect(groupOpeningHoursLookStale(fresh.openingHours, NOW)).toBe(false);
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

  test("en ändring av webbplatsen gör inte gruppens gamla öppettider nya", () => {
    const resolved = resolvePracticalInfo(
      input({
        group: {
          website: "https://egen.se/",
          openingHours: groupHours,
          websiteUpdatedAt: "2026-12-01T00:00:00Z",
          openingHoursUpdatedAt: "2026-04-01T00:00:00Z",
        },
      }),
    );
    expect(groupOpeningHoursLookStale(resolved.openingHours, NOW)).toBe(true);
  });
});
