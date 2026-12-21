import { describe, expect, test } from "bun:test";

import {
  geoapifyOsmIdentity,
  isSameProviderPlace,
  parseProviderPlaceDetailsPayload,
  ProviderTemporarilyUnavailableError,
} from "./place-details-provider.server";

// Verkligt par från staging: samma OSM-nod (58 Dim Sum), olika koordinatdel i id:t.
const DIM_SUM_A =
  "51506562049e1532405984c6021544a84d40f00103f9013fd78d4f0000000092030a35382044696d2053756d";
const DIM_SUM_B =
  "51506562049e1532405958c5051544a84d40f00103f9013fd78d4f0000000092030a35382044696d2053756d";
// En annan nod (Amida) och en way (Stazione).
const AMIDA = "51dfe2e13d07143240597007ea9447a84d40f00103f9019507835900000000920305416d696461";
const STAZIONE_WAY =
  "51d6400466cf3232405907b53a947ca64d40f00102f901debe8a05000000009203085374617a696f6e65";

function payload(properties: Record<string, unknown>) {
  return { features: [{ properties: { feature_type: "details", ...properties } }] };
}

describe("parseProviderPlaceDetailsPayload", () => {
  test("skiljer på saknat fält och fält som inte gick att tolka", () => {
    const missing = parseProviderPlaceDetailsPayload(
      payload({ name: "Krogen", datasource: { raw: { name: "Krogen" } } }),
    );
    expect(missing).toMatchObject({ status: "ok", websiteAbsent: true, openingHoursAbsent: true });

    const unreadable = parseProviderPlaceDetailsPayload(
      payload({
        name: "Krogen",
        website: "inte en url med mellanslag",
        datasource: { raw: { opening_hours: 'Mo-Fr 11:00-21:00 || PH off "ring"' } },
      }),
    );
    if (unreadable.status !== "ok") throw new Error("expected ok");
    expect(unreadable.websiteAbsent).toBe(false);
    expect(unreadable.openingHoursAbsent).toBe(false);
  });

  test("läser contact:website, kontrolldatum och kök", () => {
    const result = parseProviderPlaceDetailsPayload(
      payload({
        name: "Krogen",
        categories: ["catering.restaurant.pizza"],
        datasource: {
          raw: {
            "contact:website": "https://krogen.se",
            opening_hours: "Mo-Su 11:00-22:00",
            "check_date:opening_hours": "2026-03-04",
            cuisine: "italian;pizza",
          },
        },
      }),
      "2026-12-20T00:00:00.000Z",
    );
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.details.website).toBe("https://krogen.se/");
    expect(result.details.openingHours).not.toBeNull();
    expect(result.openingHoursCheckDate).toBe("2026-03-04");
    expect(result.cuisines.length).toBeGreaterThan(0);
    expect(result.details.fetchedAt).toBe("2026-12-20T00:00:00.000Z");
  });

  test("ett ogiltigt kontrolldatum ignoreras", () => {
    const result = parseProviderPlaceDetailsPayload(
      payload({
        opening_hours: "Mo-Su 11:00-22:00",
        datasource: { raw: { "check_date:opening_hours": "2026-02-31" } },
      }),
    );
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.openingHoursCheckDate).toBeNull();
  });

  test("ett tomt svar betyder att stället inte hittas; ett trasigt svar är ett tillfälligt fel", () => {
    expect(parseProviderPlaceDetailsPayload({ features: [] })).toEqual({ status: "not_found" });
    expect(() => parseProviderPlaceDetailsPayload({})).toThrow(ProviderTemporarilyUnavailableError);
    expect(() =>
      parseProviderPlaceDetailsPayload({
        features: [
          { properties: { feature_type: "details" } },
          { properties: { feature_type: "details" } },
        ],
      }),
    ).toThrow(ProviderTemporarilyUnavailableError);
  });

  test("returnerar aldrig rådata", () => {
    const result = parseProviderPlaceDetailsPayload(
      payload({ datasource: { raw: { secret_tag: "x", opening_hours: "24/7" } } }),
    );
    expect(JSON.stringify(result)).not.toContain("secret_tag");
  });

  test("ett svar för ett annat id skriver ingenting", () => {
    expect(() =>
      parseProviderPlaceDetailsPayload(
        payload({ place_id: "annat-id", name: "Krogen", datasource: { raw: {} } }),
        undefined,
        "begart-id",
      ),
    ).toThrow(ProviderTemporarilyUnavailableError);
    expect(() =>
      parseProviderPlaceDetailsPayload(
        payload({ name: "Krogen", datasource: { raw: {} } }),
        undefined,
        "begart-id",
      ),
    ).toThrow(ProviderTemporarilyUnavailableError);
    const ok = parseProviderPlaceDetailsPayload(
      payload({ place_id: "begart-id", name: "Krogen", datasource: { raw: {} } }),
      undefined,
      "begart-id",
    );
    expect(ok.status).toBe("ok");
  });

  test("samma OSM-objekt med annan koordinatdel i id:t godtas", () => {
    expect(geoapifyOsmIdentity(DIM_SUM_A)).toBe("node:1334695743");
    expect(geoapifyOsmIdentity(STAZIONE_WAY)).toBe("way:92978910");
    expect(geoapifyOsmIdentity("begart-id")).toBeNull();
    expect(isSameProviderPlace(DIM_SUM_B, DIM_SUM_A)).toBe(true);
    expect(isSameProviderPlace(AMIDA, DIM_SUM_A)).toBe(false);
    const result = parseProviderPlaceDetailsPayload(
      payload({ place_id: DIM_SUM_B, name: "58 Dim Sum", datasource: { raw: {} } }),
      undefined,
      DIM_SUM_A,
    );
    expect(result).toMatchObject({ status: "ok", providerIdVariant: true });
  });

  test("ett annat OSM-objekt avvisas med kategorin identity_mismatch", () => {
    let error: unknown;
    try {
      parseProviderPlaceDetailsPayload(
        payload({ place_id: AMIDA, name: "Amida", datasource: { raw: {} } }),
        undefined,
        DIM_SUM_A,
      );
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ProviderTemporarilyUnavailableError);
    expect((error as ProviderTemporarilyUnavailableError).code).toBe("identity_mismatch");
  });

  test("tomma egenskaper är ett tillfälligt fel, inte ett borttaget värde", () => {
    expect(() => parseProviderPlaceDetailsPayload(payload({}))).toThrow(
      ProviderTemporarilyUnavailableError,
    );
  });

  test("utan källans taggar markeras inget fält som borttaget", () => {
    const partial = parseProviderPlaceDetailsPayload(payload({ name: "Krogen" }));
    expect(partial).toMatchObject({
      status: "ok",
      websiteAbsent: false,
      openingHoursAbsent: false,
    });
  });
});
