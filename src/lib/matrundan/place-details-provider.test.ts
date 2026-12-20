import { describe, expect, test } from "bun:test";

import {
  parseProviderPlaceDetailsPayload,
  ProviderTemporarilyUnavailableError,
} from "./place-details-provider.server";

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
