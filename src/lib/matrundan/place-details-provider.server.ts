import { cuisinesFromGeoapify } from "./geoapify-normalize";
import { parseOpeningHours } from "./opening-hours";
import { PLACE_DATA_ATTRIBUTION, type PlaceExternalDetails } from "./place-external-details";
import {
  EXTERNAL_OSM_TYPES,
  isUsableExternalLocation,
  type ExternalOsmType,
  type ExternalPlaceLocation,
} from "./place-location-sync";
import { isCredibleStreetAddress, normalizeWebsiteUrl } from "./place-links";

/**
 * Den enda vägen till Geoapify Place Details för praktisk platsinformation.
 * Används både när någon öppnar ett ställe och av den nattliga
 * återverifieringen, så att tolkningen alltid är densamma.
 *
 * Skillnaden mellan "källan saknar värdet" och "värdet gick inte att tolka"
 * är avgörande: bara det första får markera ett fält som borttaget ur källan.
 */

const REQUEST_TIMEOUT_MS = 10_000;

type Raw = Record<string, unknown>;

interface Properties {
  place_id?: unknown;
  name?: unknown;
  address_line1?: unknown;
  formatted?: unknown;
  street?: unknown;
  housenumber?: unknown;
  suburb?: unknown;
  neighbourhood?: unknown;
  quarter?: unknown;
  district?: unknown;
  city?: unknown;
  town?: unknown;
  village?: unknown;
  municipality?: unknown;
  county?: unknown;
  lat?: unknown;
  lon?: unknown;
  opening_hours?: unknown;
  website?: unknown;
  categories?: unknown;
  feature_type?: unknown;
  timezone?: { name?: unknown } | null;
  datasource?: { raw?: Raw | null } | null;
}

export interface ProviderPlaceDetails {
  details: PlaceExternalDetails;
  /** Källan har inget webbplatsfält alls (inte: ett fält som inte gick att tolka). */
  websiteAbsent: boolean;
  /** Källan har inget öppettidsfält alls (inte: tider som inte gick att tolka). */
  openingHoursAbsent: boolean;
  openingHoursCheckDate: string | null;
  cuisines: string[];
  /** Svaret gällde samma OSM-objekt men med annan koordinatdel i id:t. */
  providerIdVariant?: boolean;
}

export type ProviderPlaceDetailsResult =
  ({ status: "ok" } & ProviderPlaceDetails) | { status: "not_found" };

/** Felkategori för loggning och sammanställning. Innehåller inga platsdata. */
export type ProviderFailureCode =
  | "identity_mismatch"
  | "unexpected_response"
  | "incomplete_response"
  | "rate_limited"
  | "provider_error"
  | "http_error"
  | "timeout"
  | "network";

export class ProviderTemporarilyUnavailableError extends Error {
  readonly code: ProviderFailureCode;
  constructor(
    message = "Kartdata kan inte hämtas just nu. Försök igen om en stund.",
    code: ProviderFailureCode = "provider_error",
  ) {
    super(message);
    this.name = "ProviderTemporarilyUnavailableError";
    this.code = code;
  }
}

const GEOAPIFY_OSM_TYPES: Record<number, string> = {
  1: "node",
  2: "way",
  3: "node",
  4: "relation",
};

/**
 * Geoapifys place_id kodar koordinater följt av OSM-typ och OSM-id. Koordinatdelen
 * kan skilja sig i sista decimalerna mellan två svar för samma objekt, så
 * identiteten jämförs på OSM-objektet. Returnerar null för id som inte följer
 * det kända formatet; då krävs exakt likhet.
 */
export function geoapifyOsmIdentity(providerPlaceId: string): string | null {
  const hex = providerPlaceId.trim();
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length < 62 || hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  if (bytes[0] !== 0x51 || bytes[9] !== 0x59) return null;
  if (bytes[18] !== 0xf0 || bytes[19] !== 0x01 || bytes[21] !== 0xf9 || bytes[22] !== 0x01) {
    return null;
  }
  const type = GEOAPIFY_OSM_TYPES[bytes[20]];
  if (!type) return null;
  let id = 0n;
  for (let i = 30; i >= 23; i -= 1) id = (id << 8n) | BigInt(bytes[i]);
  return id > 0n ? `${type}:${id}` : null;
}

/** Samma ställe: exakt samma id, eller samma OSM-objekt när båda id:n går att läsa. */
export function isSameProviderPlace(received: string, expected: string): boolean {
  if (received.trim() === expected.trim()) return true;
  const a = geoapifyOsmIdentity(received);
  const b = geoapifyOsmIdentity(expected);
  return a !== null && a === b;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function hasValue(value: unknown): boolean {
  return typeof value === "string" ? value.trim().length > 0 : value != null;
}

function normalizeOsmType(value: unknown): ExternalOsmType | null {
  const normalized = text(value).toLocaleLowerCase("en-US");
  return EXTERNAL_OSM_TYPES.includes(normalized as ExternalOsmType)
    ? (normalized as ExternalOsmType)
    : null;
}

function normalizeOsmId(value: unknown): string | null {
  const normalized = typeof value === "number" ? String(value) : text(value);
  return /^\d+$/.test(normalized) ? normalized : null;
}

function normalizeExternalLocation(properties: Properties): ExternalPlaceLocation | null {
  const placeName = text(properties.name);
  const street = [text(properties.street), text(properties.housenumber)].filter(Boolean).join(" ");
  const addressLine = text(properties.address_line1);
  const formattedFirstLine = text(text(properties.formatted).split(",")[0]);
  const address =
    street ||
    (isCredibleStreetAddress(addressLine, placeName) ? addressLine : "") ||
    (isCredibleStreetAddress(formattedFirstLine, placeName) ? formattedFirstLine : "");
  const city = text(
    text(properties.city) ||
      text(properties.town) ||
      text(properties.village) ||
      text(properties.municipality) ||
      text(properties.county),
  );
  const area =
    text(
      text(properties.suburb) ||
        text(properties.neighbourhood) ||
        text(properties.quarter) ||
        text(properties.district),
    ) || null;
  const lat = properties.lat;
  const lng = properties.lon;
  if (!address || !city) return null;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const raw = properties.datasource?.raw ?? undefined;
  const osmType = normalizeOsmType(raw?.osm_type);
  const osmId = normalizeOsmId(raw?.osm_id);
  const location: ExternalPlaceLocation = {
    address,
    area,
    city,
    lat,
    lng,
    osmType: osmType && osmId ? osmType : null,
    osmId: osmType && osmId ? osmId : null,
  };
  return isUsableExternalLocation(location, placeName) ? location : null;
}

function checkDate(value: unknown): string | null {
  const candidate = text(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return null;
  const parsed = new Date(`${candidate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== candidate) {
    return null;
  }
  return parsed.getTime() <= Date.now() + 24 * 60 * 60 * 1000 ? candidate : null;
}

function selectDetailsFeature(features: unknown[]): Properties | null {
  const withProperties = features
    .map((feature) =>
      feature && typeof feature === "object"
        ? ((feature as { properties?: Properties }).properties ?? null)
        : null,
    )
    .filter((properties): properties is Properties => Boolean(properties));
  // Ett id-uppslag ger en auktoritativ details-post. Välj aldrig godtyckligt
  // bland relaterade objekt om svaret innehåller flera.
  const details = withProperties.filter((properties) => properties.feature_type === "details");
  if (details.length === 1) return details[0];
  if (details.length === 0 && withProperties.length === 1) return withProperties[0];
  return null;
}

/**
 * Ren tolkning av ett Place Details-svar. Exporteras för tester.
 *
 * Svaret måste gälla det begärda stället: samma id, eller samma OSM-objekt när
 * bara koordinatdelen i Geoapifys id skiljer sig. Ett svar för ett annat objekt
 * eller ett svar utan läsbara egenskaper behandlas som tillfälligt otillgängligt
 * och skriver ingenting.
 * Ett fält markeras som saknat i källan bara när svaret innehåller källans
 * fullständiga taggar; annars är det okänt.
 */
export function parseProviderPlaceDetailsPayload(
  payload: unknown,
  fetchedAt: string = new Date().toISOString(),
  expectedProviderPlaceId?: string,
): ProviderPlaceDetailsResult {
  const features =
    payload && typeof payload === "object" ? (payload as { features?: unknown }).features : null;
  if (!Array.isArray(features)) {
    throw new ProviderTemporarilyUnavailableError(
      "Karttjänsten returnerade ett oväntat svar.",
      "unexpected_response",
    );
  }
  if (features.length === 0) return { status: "not_found" };
  const properties = selectDetailsFeature(features);
  if (!properties) {
    throw new ProviderTemporarilyUnavailableError(
      "Karttjänsten returnerade ett oväntat svar.",
      "unexpected_response",
    );
  }

  if (
    expectedProviderPlaceId !== undefined &&
    (typeof properties.place_id !== "string" ||
      !isSameProviderPlace(properties.place_id, expectedProviderPlaceId))
  ) {
    throw new ProviderTemporarilyUnavailableError(
      "Kartdatan gällde inte det här stället. Försök igen senare.",
      "identity_mismatch",
    );
  }
  const rawValue = properties.datasource?.raw;
  const hasRaw = Boolean(rawValue) && typeof rawValue === "object" && !Array.isArray(rawValue);
  const hasIdentity =
    hasValue(properties.name) ||
    hasRaw ||
    (typeof properties.lat === "number" && typeof properties.lon === "number");
  if (!hasIdentity) {
    throw new ProviderTemporarilyUnavailableError(
      "Karttjänsten returnerade ett ofullständigt svar.",
      "incomplete_response",
    );
  }
  const raw: Raw = hasRaw ? (rawValue as Raw) : {};
  const rawWebsite = [properties.website, raw.website, raw["contact:website"]].find(hasValue);
  const rawOpeningHours = [properties.opening_hours, raw.opening_hours].find(hasValue);
  const website = typeof rawWebsite === "string" ? (normalizeWebsiteUrl(rawWebsite) ?? null) : null;
  const openingHours =
    typeof rawOpeningHours === "string" ? parseOpeningHours(rawOpeningHours) : null;

  return {
    status: "ok",
    details: {
      openingHours,
      website,
      timezone: text(properties.timezone?.name) || null,
      location: normalizeExternalLocation(properties),
      fetchedAt,
      attribution: PLACE_DATA_ATTRIBUTION,
    },
    websiteAbsent: hasRaw && rawWebsite === undefined,
    openingHoursAbsent: hasRaw && rawOpeningHours === undefined,
    openingHoursCheckDate: openingHours ? checkDate(raw["check_date:opening_hours"]) : null,
    cuisines: cuisinesFromGeoapify(
      properties as unknown as Parameters<typeof cuisinesFromGeoapify>[0],
    ),
    providerIdVariant:
      expectedProviderPlaceId !== undefined &&
      typeof properties.place_id === "string" &&
      properties.place_id.trim() !== expectedProviderPlaceId.trim(),
  };
}

function readKey(): string {
  const key = process.env.GEOAPIFY_API_KEY?.trim();
  if (!key) throw new Error("Kartdata kan inte hämtas just nu.");
  return key;
}

export async function fetchProviderPlaceDetails(
  providerPlaceId: string,
): Promise<ProviderPlaceDetailsResult> {
  const url = new URL("https://api.geoapify.com/v2/place-details");
  url.searchParams.set("id", providerPlaceId);
  url.searchParams.set("features", "details");
  url.searchParams.set("lang", "sv");
  url.searchParams.set("apiKey", readKey());

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (response.status === 404) return { status: "not_found" };
    if (response.status === 429) {
      throw new ProviderTemporarilyUnavailableError(undefined, "rate_limited");
    }
    if (response.status >= 500) throw new ProviderTemporarilyUnavailableError();
    if (!response.ok) {
      throw new ProviderTemporarilyUnavailableError("Kartdata kunde inte hämtas.", "http_error");
    }
    return parseProviderPlaceDetailsPayload(
      await response.json(),
      new Date().toISOString(),
      providerPlaceId,
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ProviderTemporarilyUnavailableError(
        "Kartdatan tog för lång tid att hämta. Försök igen.",
        "timeout",
      );
    }
    if (error instanceof ProviderTemporarilyUnavailableError) throw error;
    if (error instanceof SyntaxError) {
      throw new ProviderTemporarilyUnavailableError(
        "Karttjänsten returnerade ett oväntat svar.",
        "unexpected_response",
      );
    }
    if (error instanceof TypeError) {
      throw new ProviderTemporarilyUnavailableError(undefined, "network");
    }
    throw error instanceof Error ? error : new ProviderTemporarilyUnavailableError();
  } finally {
    clearTimeout(timeout);
  }
}

/** Bakåtkompatibel form för flöden som bara behöver detaljerna. */
export async function fetchPlaceDetailsOrThrow(
  providerPlaceId: string,
): Promise<ProviderPlaceDetails> {
  const result = await fetchProviderPlaceDetails(providerPlaceId);
  if (result.status === "not_found") {
    throw new Error("Stället hittades inte längre i kartdatan.");
  }
  return result;
}
