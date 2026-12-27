import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { resolveSearchAreaBoundary } from "./geoapify-boundaries.functions";

// Vilken Geoapify-källa som frågas först avgör både träffsäkerhet och antalet
// anrop. Nätverket ersätts vid systemgränsen; inga riktiga anrop görs.

const polygon = (placeId: string, name: string) => ({
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [18, 59],
        [19, 59],
        [18, 60],
        [18, 59],
      ],
    ],
  },
  properties: { name, place_id: placeId },
});
const point = { geometry: { type: "Point", coordinates: [18.3, 59.3] }, properties: {} };

type Responder = (url: URL) => { features: unknown[] };
let responder: Responder = () => ({ features: [] });
const requests: string[] = [];
const originalFetch = globalThis.fetch;
const originalKey = process.env.GEOAPIFY_API_KEY;

function describeRequest(url: URL): string {
  const features = url.searchParams.get("features");
  return features ? `${url.pathname}?features=${features}` : url.pathname;
}

beforeAll(() => {
  process.env.GEOAPIFY_API_KEY = "exempelnyckel";
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
    const url = new URL(String(input));
    requests.push(describeRequest(url));
    return new Response(JSON.stringify(responder(url)), {
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.GEOAPIFY_API_KEY;
  else process.env.GEOAPIFY_API_KEY = originalKey;
});

beforeEach(() => {
  requests.length = 0;
});

describe("sökområdets gräns från Geoapify", () => {
  test("en kommun hämtar sin administrativa gräns direkt utan platsdetaljer", async () => {
    responder = () => ({ features: [polygon("gräns-nacka", "Nacka kommun")] });

    const result = await resolveSearchAreaBoundary({
      placeId: "kommun-nacka",
      label: "Nacka kommun",
      resultType: "municipality",
    });

    expect(result).toMatchObject({ searchMode: "boundary", boundaryPlaceId: "gräns-nacka" });
    expect(requests).toEqual(["/v1/boundaries/part-of"]);
  });

  test("en kommun utan administrativ träff provar platsdetaljerna efteråt", async () => {
    responder = (url) =>
      url.pathname === "/v2/place-details"
        ? { features: [polygon("detalj-värmdö", "Värmdö kommun")] }
        : { features: [polygon("gräns-annan", "Någon annan kommun")] };

    const result = await resolveSearchAreaBoundary({
      placeId: "kommun-värmdö",
      label: "Värmdö kommun",
      resultType: "municipality",
    });

    expect(result).toMatchObject({ searchMode: "boundary", boundaryPlaceId: "detalj-värmdö" });
    expect(requests).toEqual(["/v1/boundaries/part-of", "/v2/place-details?features=details"]);
  });

  test("en ort provar platsdetaljerna först och ber om full geometri bara vid behov", async () => {
    responder = (url) => {
      if (url.pathname !== "/v2/place-details") return { features: [] };
      return url.searchParams.get("features") === "details"
        ? { features: [point] }
        : { features: [polygon("ort-gustavsberg", "Gustavsberg")] };
    };

    const result = await resolveSearchAreaBoundary({
      placeId: "ort-gustavsberg",
      label: "Gustavsberg",
      resultType: "town",
    });

    expect(result).toMatchObject({ searchMode: "boundary", boundaryPlaceId: "ort-gustavsberg" });
    expect(requests).toEqual([
      "/v2/place-details?features=details",
      "/v2/place-details?features=details,details.full_geometry",
    ]);
  });

  test("en gatuadress söker runt en punkt utan att fråga Geoapify", async () => {
    const result = await resolveSearchAreaBoundary({
      placeId: "adress-1",
      label: "Skärgårdsvägen 8",
      resultType: "street",
    });

    expect(result).toEqual({ searchMode: "point", boundary: null, boundaryPlaceId: null });
    expect(requests).toEqual([]);
  });
});
