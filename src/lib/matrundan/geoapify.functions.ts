/**
 * Autentiserad serveradapter för Geoapify.
 * GEOAPIFY_API_KEY läses endast på servern och skickas aldrig till klienten.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { APP_ENVIRONMENT, OSM_PRODUCTION_ENABLED } from "@/lib/app-environment";
import { getRequest } from "@tanstack/react-start/server";
import { isOsmEnvironmentEnabled, osmRequestEnvironment } from "./osm-runtime-policy";
import { osmSearchCriteria } from "./osm-search-catalogue";
import {
  osmCatalogueCursorSchema,
  osmCatalogueFilterSchema,
  osmCatalogueResponseSchema,
} from "./osm-search-v2";
import {
  normalizeLocationFeature,
  normalizePlaceFeature,
  addressFromGeoapify,
  cityFromGeoapify,
  areaFromGeoapify,
  type NormalizedLocationSuggestion,
  type NormalizedPlaceSuggestion,
} from "./geoapify-normalize";
import {
  geoapifyCategoriesForPlaceSearchIntent,
  GEOAPIFY_DISCOVERY_CATEGORIES,
  geoapifyNameQueryForPlaceSearchIntent,
  hasStructuredGeoapifyMapping,
} from "./geoapify-place-search";
import {
  genericPlaceSearchSuggestions,
  matchesPlaceSearchIntent,
  resolveDiscoverySearchIntent,
  resolvePlaceSearchIntent,
  type SelectedPlaceSearchFilter,
} from "./place-search-intent";
import { createGeoapifyNameSearchAnchorResolver } from "./geoapify-name-search.server";
import { distanceKm } from "./manual-place-source-linking";
import { isBoundaryEligibleResultType } from "./search-areas";
import { expandedNameRadiusKm } from "./place-search-expansion";
import { matchesTypoPlaceName, typoProviderSearchSeed } from "./place-search-typo";
import { createShortLivedRequestCache } from "./short-lived-request-cache";
import {
  budgetProviderRequest,
  estimatedGeoapifyCredits,
  withPlaceSearchBudget,
  remainingPlaceSearchTimeMs,
  recordPlaceSearchCacheHit,
} from "./place-search-budget.server";
import {
  canonicalPlaceCandidateSchema,
  providerIdentityReviewSchema,
} from "./place-discovery.schemas";
import {
  placeWithinBoundary,
  placeDistanceKm,
  matchesSpecificPlaceName,
  isSpecificPlaceName,
  manualFallbackProviderCandidates,
  normalizePlaceIdentity,
} from "./place-discovery";
import type { SearchAreaBoundaryGeometry, SearchAreaMode } from "./types";

import { searchGeoapifyCatalogue, type SearchStreamCursor } from "./geoapify-catalogue-search";
import { searchConceptById } from "./search-catalogue";
import { sourceIdentityKey } from "./place-search-evidence";
import {
  canonicalSearchCuisines,
  canonicalRelatedSearchFilters,
  savedPlaceSearchEvidence,
  searchRelevanceRank,
} from "./place-search-intent";

const REQUEST_TIMEOUT_MS = 10_000;
const WIDE_AREA_RADIUS_KM = 50;
const DISCOVERY_PAGE_SIZE = 20;
const FALLBACK_PROVIDER_LIMIT = 50;
const GEOAPIFY_CACHE_TTL_MS = 5 * 60_000;

type GeoapifyPayload = { features?: unknown[] };
type GeoapifyFeature = {
  geometry?: { type?: unknown; coordinates?: unknown } | null;
  properties?: Record<string, unknown>;
};

const geoapifyResponseCache = createShortLivedRequestCache<GeoapifyPayload>({
  ttlMs: GEOAPIFY_CACHE_TTL_MS,
  maxEntries: 250,
});

const resolveNameSearchAnchor = createGeoapifyNameSearchAnchorResolver(callGeoapify, {
  ttlMs: GEOAPIFY_CACHE_TTL_MS,
  maxEntries: 250,
});

const radiusSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(5),
  z.literal(10),
  z.literal(25),
  z.literal(50),
  z.null(),
]);

const searchModeSchema = z.enum(["point", "boundary"]);

export type MultiAreaPlaceSuggestion = NormalizedPlaceSuggestion & {
  nearestAreaLabel: string;
  nearestAreaId: string;
  matchingAreaLabels: string[];
  matchingAreaIds: string[];
  searchAreaGroup?: "nearby" | "name-outside";
  searchMatchType?: "tolerant";
};

type RankedMultiAreaPlaceSuggestion = MultiAreaPlaceSuggestion & {
  nearestAreaSearchMode: SearchAreaMode;
};

export interface MultiAreaSearchResponse {
  results: MultiAreaPlaceSuggestion[];
  failedAreaLabels: string[];
  hasMore: boolean;
  nextOffset: number;
  areaOffsets: Record<string, number>;
  exhaustedAreaIds: string[];
  failedAreaIds: string[];
  streamCursors?: Record<string, SearchStreamCursor>;
}

export interface SearchAreaBoundaryResponse {
  searchMode: SearchAreaMode;
  boundary: SearchAreaBoundaryGeometry | null;
}

type PlaceSearchPage = {
  cursor?: SearchStreamCursor;
  incomplete?: boolean;
  results: NormalizedPlaceSuggestion[];
  hasMore: boolean;
  nextOffset: number;
};

type SearchAreaInput = {
  lat: number;
  lng: number;
  radiusKm: number | null;
  searchMode?: SearchAreaMode;
  placeId?: string;
};

function readKey(): string {
  const key = process.env.GEOAPIFY_API_KEY?.trim();
  if (!key) {
    throw new Error(
      "GEOAPIFY_NOT_CONFIGURED: Platssökningen är ännu inte aktiverad. Lägg till GEOAPIFY_API_KEY som serverhemlighet.",
    );
  }
  return key;
}

function cacheKeyForGeoapify(url: URL): string {
  const safe = new URL(url);
  safe.searchParams.delete("apiKey");
  return safe.toString();
}

async function fetchGeoapify(url: URL): Promise<GeoapifyPayload> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    Math.min(REQUEST_TIMEOUT_MS, remainingPlaceSearchTimeMs()),
  );
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (response.status === 429) {
      throw new Error(
        "GEOAPIFY_RATE_LIMIT: Platssökningen används mycket just nu. Försök igen om en stund.",
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error("GEOAPIFY_CONFIG_ERROR: Geoapify-nyckeln kunde inte användas.");
    }
    if (!response.ok) {
      throw new Error(`GEOAPIFY_UNAVAILABLE: Geoapify svarade med status ${response.status}.`);
    }
    const json = (await response.json()) as unknown;
    if (
      !json ||
      typeof json !== "object" ||
      !("features" in json) ||
      !Array.isArray(json.features)
    ) {
      throw new Error("GEOAPIFY_MALFORMED: Geoapify returnerade ett oväntat svar.");
    }
    return json as GeoapifyPayload;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("GEOAPIFY_TIMEOUT: Platssökningen tog för lång tid. Försök igen.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function callGeoapify(url: URL): Promise<GeoapifyPayload> {
  let cacheMiss = false;
  const payload = await geoapifyResponseCache.get(cacheKeyForGeoapify(url), () => {
    cacheMiss = true;
    return budgetProviderRequest(estimatedGeoapifyCredits(url), () => fetchGeoapify(url));
  });
  if (!cacheMiss) recordPlaceSearchCacheHit();
  return payload;
}

function boundaryGeometry(feature: unknown): SearchAreaBoundaryGeometry | null {
  if (!feature || typeof feature !== "object") return null;
  const geometry = (feature as GeoapifyFeature).geometry;
  if (!geometry || !Array.isArray(geometry.coordinates)) return null;
  if (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon") return null;
  return geometry as SearchAreaBoundaryGeometry;
}

async function loadBoundaryWithFeatures(
  placeId: string,
  features: "details" | "details,details.full_geometry",
): Promise<SearchAreaBoundaryGeometry | null> {
  const url = new URL("https://api.geoapify.com/v2/place-details");
  url.searchParams.set("id", placeId);
  url.searchParams.set("features", features);
  url.searchParams.set("lang", "sv");
  url.searchParams.set("apiKey", readKey());
  const json = await callGeoapify(url);
  for (const feature of json.features ?? []) {
    const geometry = boundaryGeometry(feature);
    if (geometry) return geometry;
  }
  return null;
}

async function loadBoundary(placeId: string): Promise<SearchAreaBoundaryGeometry | null> {
  const detailsBoundary = await loadBoundaryWithFeatures(placeId, "details");
  if (detailsBoundary) return detailsBoundary;

  // Normal Place Details är förstahandsvalet. Geoapifys full_geometry är en
  // tilläggsfeature till details och begärs därför tillsammans med basdetaljen.
  return loadBoundaryWithFeatures(placeId, "details,details.full_geometry");
}

async function resolveSearchAreaBoundary(input: {
  placeId: string;
  resultType?: string;
}): Promise<SearchAreaBoundaryResponse> {
  if (!isBoundaryEligibleResultType(input.resultType)) {
    return { searchMode: "point", boundary: null };
  }
  const boundary = await loadBoundary(input.placeId);
  return boundary ? { searchMode: "boundary", boundary } : { searchMode: "point", boundary: null };
}

async function searchPlacesAtArea(
  input: SearchAreaInput & {
    text?: string;
    intentMode?: "auto" | "literal";
    selectedFilter?: SelectedPlaceSearchFilter;
    limit?: number;
    offset?: number;
    cursor?: SearchStreamCursor;
    parallelCatalogueStreams?: boolean;
    /** The original #464 name recovery is used only for the primary search. */
    allowNameAnchorRecovery?: boolean;
    /** Verified Geocoding bias; the original spatial filter is unchanged. */
    nameBias?: { lat: number; lng: number };
  },
): Promise<PlaceSearchPage> {
  const radiusKm = input.radiusKm ?? WIDE_AREA_RADIUS_KM;
  const intent = resolveDiscoverySearchIntent(input.text, input.intentMode, input.selectedFilter);
  const requestedLimit = Math.min(input.limit ?? DISCOVERY_PAGE_SIZE, 50);
  const providerAlreadyAppliedIntent = hasStructuredGeoapifyMapping(intent);
  const nameQuery = geoapifyNameQueryForPlaceSearchIntent(intent);
  const needsLocalFiltering =
    intent.kind !== "browse" && !providerAlreadyAppliedIntent && !nameQuery;
  const providerLimit = needsLocalFiltering
    ? Math.max(requestedLimit, FALLBACK_PROVIDER_LIMIT)
    : requestedLimit;
  const offset = input.offset ?? 0;
  const searchMode = input.searchMode === "boundary" ? "boundary" : "point";

  if (searchMode === "boundary" && !input.placeId?.trim()) {
    throw new Error("GEOAPIFY_MALFORMED: Sökområdet saknar verifierad provideridentitet.");
  }

  const url = new URL("https://api.geoapify.com/v2/places");
  url.searchParams.set("categories", geoapifyCategoriesForPlaceSearchIntent(intent).join(","));
  url.searchParams.set(
    "filter",
    searchMode === "boundary"
      ? `place:${input.placeId!.trim()}`
      : `circle:${input.lng},${input.lat},${Math.round(radiusKm * 1000)}`,
  );
  url.searchParams.set(
    "bias",
    `proximity:${input.nameBias?.lng ?? input.lng},${input.nameBias?.lat ?? input.lat}`,
  );
  url.searchParams.set("lang", "sv");
  url.searchParams.set("limit", String(providerLimit));
  if (offset > 0) url.searchParams.set("offset", String(offset));
  if (nameQuery) url.searchParams.set("name", nameQuery);
  url.searchParams.set("apiKey", readKey());

  const conceptId =
    intent.kind === "food-tag"
      ? intent.tagId
      : intent.kind === "category"
        ? `category:${intent.category}`
        : "";
  if (searchConceptById(conceptId)) {
    return searchGeoapifyCatalogue({
      url,
      intent,
      limit: requestedLimit,
      cursor: input.cursor,
      parallelStreams: input.parallelCatalogueStreams,
      fetch: callGeoapify,
    });
  }

  const anchor =
    nameQuery && input.allowNameAnchorRecovery !== false
      ? await resolveNameSearchAnchor(url, intent)
      : null;
  if (anchor) url.searchParams.set("bias", `proximity:${anchor.lng},${anchor.lat}`);

  const json = await callGeoapify(url);
  const rawFeatureCount = json.features?.length ?? 0;
  const seen = new Set<string>();
  const normalized: NormalizedPlaceSuggestion[] = [];
  for (const feature of json.features ?? []) {
    const place = normalizePlaceFeature(feature as Parameters<typeof normalizePlaceFeature>[0]);
    if (!place || seen.has(place.externalId)) continue;
    seen.add(place.externalId);
    place.searchIdentityKey = sourceIdentityKey(place.raw);

    if (!providerAlreadyAppliedIntent && !matchesPlaceSearchIntent(place, intent)) {
      continue;
    }
    if (anchor || input.nameBias) {
      // Provider distance now refers to the anchor, not the user's search point.
      place.distanceKm =
        typeof place.lat === "number" &&
        Number.isFinite(place.lat) &&
        typeof place.lng === "number" &&
        Number.isFinite(place.lng)
          ? distanceKm(input, { lat: place.lat, lng: place.lng })
          : undefined;
    }
    normalized.push(place);
  }

  normalized.sort((a, b) => {
    const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
    const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
    return da - db || a.name.localeCompare(b.name, "sv-SE");
  });

  return {
    results: normalized,
    hasMore: rawFeatureCount >= providerLimit,
    nextOffset: offset + providerLimit,
  };
}

export const geoapifyAutocompleteLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        text: z.string().trim().min(2).max(120),
        limit: z.number().int().min(1).max(8).optional(),
        biasLat: z.number().min(-90).max(90).optional(),
        biasLng: z.number().min(-180).max(180).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => lookupAreaSuggestions(data));

async function lookupAreaSuggestions(data: {
  text: string;
  limit?: number;
  biasLat?: number;
  biasLng?: number;
}): Promise<NormalizedLocationSuggestion[]> {
  const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
  url.searchParams.set("text", data.text);
  url.searchParams.set("filter", "countrycode:se");
  url.searchParams.set("lang", "sv");
  url.searchParams.set("format", "geojson");
  url.searchParams.set("limit", String(data.limit ?? 6));
  if (data.biasLat != null && data.biasLng != null) {
    url.searchParams.set("bias", `proximity:${data.biasLng},${data.biasLat}`);
  } else {
    url.searchParams.set("bias", "countrycode:se");
  }
  url.searchParams.set("apiKey", readKey());

  const json = await callGeoapify(url);
  const seen = new Set<string>();
  const result: NormalizedLocationSuggestion[] = [];
  for (const feature of json.features ?? []) {
    const normalized = normalizeLocationFeature(
      feature as Parameters<typeof normalizeLocationFeature>[0],
    );
    if (!normalized || seen.has(normalized.placeId)) continue;
    seen.add(normalized.placeId);
    result.push(normalized);
  }
  return result.slice(0, data.limit ?? 6);
}

export const geoapifyResolveSearchAreaBoundary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        placeId: z.string().trim().min(1).max(240),
        resultType: z.string().trim().max(40).optional(),
      })
      .parse(input),
  )
  .handler(
    async ({ data }): Promise<SearchAreaBoundaryResponse> => resolveSearchAreaBoundary(data),
  );

export const geoapifyLoadSearchAreaBoundaries = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        areas: z
          .array(
            z.object({
              id: z.string().min(1).max(120),
              placeId: z.string().trim().min(1).max(240),
              resultType: z.string().trim().max(40).optional(),
            }),
          )
          .max(5),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const rows = await Promise.all(
      data.areas.map(async (area) => ({
        id: area.id,
        ...(await resolveSearchAreaBoundary(area)),
      })),
    );
    return rows;
  });

export const geoapifySearchPlaces = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        text: z.string().trim().max(120).optional(),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        radiusKm: radiusSchema,
        limit: z.number().int().min(1).max(50).optional(),
        offset: z.number().int().min(0).max(10_000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<NormalizedPlaceSuggestion[]> => {
    const page = await searchPlacesAtArea({ ...data, searchMode: "point" });
    return page.results.slice(0, data.limit ?? DISCOVERY_PAGE_SIZE);
  });

const multiAreaInputSchema = z.object({
  text: z.string().trim().max(120).optional(),
  intentMode: z.enum(["auto", "literal"]).optional(),
  selectedFilter: z
    .object({ kind: z.enum(["food-tag", "category"]), id: z.string().min(1).max(120) })
    .optional(),
  centers: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        label: z.string().trim().min(1).max(180),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        searchMode: searchModeSchema.optional(),
        placeId: z.string().trim().min(1).max(240).optional(),
      }),
    )
    .min(1)
    .max(5),
  radiusKm: radiusSchema,
  limit: z.number().int().min(1).max(50).optional(),
  offset: z.number().int().min(0).max(10_000).optional(),
  streamCursors: z
    .record(
      z.object({
        version: z.literal(2).optional(),
        scope: z.string().max(4000),
        direct: z.number().int().min(0).max(10_000),
        related: z.number().int().min(0).max(10_000).optional(),
        metadata: z.number().int().min(0).max(10_000),
        metadataType: z.number().int().min(0).max(2),
        directDone: z.boolean(),
        relatedDone: z.boolean().optional(),
        metadataDone: z.boolean(),
        nextStream: z.enum(["direct", "related", "metadata"]).optional(),
      }),
    )
    .refine((value) => Object.keys(value).length <= 5)
    .optional(),
  areaOffsets: z.record(z.number().int().min(0).max(10_000)).optional(),
  exhaustedAreaIds: z.array(z.string().min(1).max(120)).max(5).optional(),
  providerRequestLimit: z.number().int().min(0).max(25).optional(),
  providerCreditLimit: z.number().int().min(0).max(40).optional(),
  searchPhase: z.enum(["primary", "recovery", "complete", "hints"]).optional(),
});

/** H3: one bounded read of the isolated OSM index across all selected areas.
 * Boundary geometries are resolved by the same server provider/cache as ordinary search.
 */
export const searchOsmMap = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        groupId: z.string().uuid(),
        centers: multiAreaInputSchema.shape.centers,
        radiusKm: radiusSchema,
        filterId: z.union([osmCatalogueFilterSchema, z.literal("map:all")]),
        bounds: z
          .tuple([
            z.number().min(-180).max(180),
            z.number().min(-90).max(90),
            z.number().min(-180).max(180),
            z.number().min(-90).max(90),
          ])
          .optional(),
      })
      .parse(input),
  )
  .handler(({ data, context }) =>
    withPlaceSearchBudget({ requests: 10, credits: 20, timeoutMs: 9_000 }, async () => {
      if (
        !isOsmEnvironmentEnabled(
          osmRequestEnvironment({
            environment: APP_ENVIRONMENT,
            requestUrl: getRequest()?.url,
            issuer: context.claims.iss,
          }),
          OSM_PRODUCTION_ENABLED,
        )
      ) {
        throw new Error("Den kompletterande sökkällan är inte tillgänglig.");
      }
      const access = await context.supabase.rpc("get_place_discovery_context_v1", {
        _group_id: data.groupId,
      });
      if (access.error) throw new Error("Gruppen kunde inte verifieras.");
      const resolved = await Promise.allSettled(
        data.centers.map(async (center) => {
          const mode = center.searchMode ?? "point";
          const area = { id: center.id, mode, lat: center.lat, lng: center.lng };
          if (mode === "point") return area;
          const geometry = center.placeId ? await loadBoundary(center.placeId) : null;
          if (!geometry) throw new Error("Sökområdets gräns kunde inte verifieras.");
          return { ...area, geometry };
        }),
      );
      const areas = resolved.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
      const failedAreaIds = data.centers
        .filter((_, index) => resolved[index].status === "rejected")
        .map((center) => center.id);
      if (!areas.length) throw new Error("Sökområdena kunde inte verifieras.");
      const result = await context.supabase.rpc("osm_map_v1", {
        _areas: JSON.parse(JSON.stringify(areas)),
        _radius_km: data.radiusKm ?? WIDE_AREA_RADIUS_KM,
        _direct: JSON.parse(JSON.stringify(osmSearchCriteria(data.filterId, "direct"))),
        _related: JSON.parse(JSON.stringify(osmSearchCriteria(data.filterId, "related"))),
        _bounds: data.bounds ?? null,
      });
      if (result.error) throw new Error("Kartunderlaget kunde inte hämtas.");
      const page = z
        .object({
          generation: z.number().int().positive(),
          overflow: z.boolean(),
          points: z
            .array(
              z.tuple([
                z.enum(["node", "way", "relation"]),
                z.number().int().positive().safe(),
                z.string(),
                z.string().nullable(),
                z.string().nullable(),
                z.string().nullable(),
                z.number().min(-90).max(90),
                z.number().min(-180).max(180),
                z.number().nonnegative().nullable(),
                z.string(),
                z.array(z.string()).min(1).max(5),
                z.string(),
                z.union([z.literal(0), z.literal(1)]),
              ]),
            )
            .max(6500),
        })
        .parse(result.data);
      return { ...page, failedAreaIds };
    }),
  );

export const searchOsmCatalogue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        groupId: z.string().uuid(),
        centers: multiAreaInputSchema.shape.centers,
        radiusKm: radiusSchema,
        filterId: osmCatalogueFilterSchema,
        cursor: osmCatalogueCursorSchema.nullable().optional(),
      })
      .parse(input),
  )
  .handler(({ data, context }) =>
    withPlaceSearchBudget({ requests: 10, credits: 20, timeoutMs: 9_000 }, async () => {
      if (
        !isOsmEnvironmentEnabled(
          osmRequestEnvironment({
            environment: APP_ENVIRONMENT,
            requestUrl: getRequest()?.url,
            issuer: context.claims.iss,
          }),
          OSM_PRODUCTION_ENABLED,
        )
      ) {
        throw new Error("Den kompletterande sökkällan är inte tillgänglig.");
      }
      const access = await context.supabase.rpc("get_place_discovery_context_v1", {
        _group_id: data.groupId,
      });
      if (access.error) throw new Error("Gruppen kunde inte verifieras.");
      const resolved = await Promise.allSettled(
        data.centers.map(async (center) => {
          const mode = center.searchMode ?? "point";
          const area = { id: center.id, mode, lat: center.lat, lng: center.lng };
          if (mode === "point") return area;
          const geometry = center.placeId ? await loadBoundary(center.placeId) : null;
          if (!geometry) throw new Error("Sökområdets gräns kunde inte verifieras.");
          return { ...area, geometry };
        }),
      );
      const areas = resolved.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
      const failedAreaIds = data.centers
        .filter((_, index) => resolved[index].status === "rejected")
        .map((center) => center.id);
      if (!areas.length) throw new Error("Sökområdena kunde inte verifieras.");
      const result = await context.supabase.rpc("osm_staging_search_v2", {
        _areas: JSON.parse(JSON.stringify(areas)),
        _radius_km: data.radiusKm ?? WIDE_AREA_RADIUS_KM,
        _direct: JSON.parse(JSON.stringify(osmSearchCriteria(data.filterId, "direct"))),
        _related: JSON.parse(JSON.stringify(osmSearchCriteria(data.filterId, "related"))),
        _limit: DISCOVERY_PAGE_SIZE,
        _cursor: data.cursor ?? null,
      });
      if (result.error) {
        if (result.error.code === "PGRST202" || result.error.code === "42883")
          throw new Error("Det kompletterande sökindexet är inte tillgängligt.");
        throw new Error("Den kompletterande sökningen kunde inte slutföras.");
      }
      const page = osmCatalogueResponseSchema.parse(result.data);
      if (page.status !== "ok") throw new Error("Det kompletterande sökindexet är inte inläst.");
      return { page, failedAreaIds };
    }),
  );

async function searchProviderAreas(
  data: z.infer<typeof multiAreaInputSchema>,
): Promise<MultiAreaSearchResponse> {
  const nameIntent = resolveDiscoverySearchIntent(data.text, data.intentMode, data.selectedFilter);
  const expandedRadius =
    data.searchPhase === "primary" &&
    nameIntent.kind === "text" &&
    nameIntent.query.trim().length >= 3 &&
    genericPlaceSearchSuggestions(nameIntent.query, 1).length === 0 &&
    data.centers.every((center) => center.searchMode !== "boundary")
      ? expandedNameRadiusKm(data.radiusKm)
      : null;
  // A pre-relevance cursor cannot mark the new association stream exhausted.
  const exhausted = new Set(
    (data.exhaustedAreaIds ?? []).filter(
      (id) => !data.streamCursors?.[id] || data.streamCursors[id].version === 2,
    ),
  );
  const centers = data.centers.filter((center) => !exhausted.has(center.id));
  const offsets = { ...(data.areaOffsets ?? {}) };
  const streamCursors = { ...(data.streamCursors ?? {}) };
  const settled = await Promise.allSettled(
    centers.map(async (center) => ({
      center,
      page: await searchPlacesAtArea({
        text: data.text,
        intentMode: data.intentMode,
        selectedFilter: data.selectedFilter,
        lat: center.lat,
        lng: center.lng,
        searchMode: center.searchMode ?? "point",
        placeId: center.placeId,
        radiusKm: expandedRadius ?? data.radiusKm,
        limit: data.limit ?? DISCOVERY_PAGE_SIZE,
        offset: offsets[center.id] ?? data.offset ?? 0,
        cursor: streamCursors[center.id],
        parallelCatalogueStreams: centers.length === 1,
        allowNameAnchorRecovery: data.searchPhase !== "primary",
      }),
    })),
  );

  const failedAreaLabels: string[] = [];
  const failedAreaIds: string[] = [];
  const merged = new Map<string, RankedMultiAreaPlaceSuggestion>();
  let firstFailure: unknown = null;
  let hasMore = false;
  let nextOffset = data.offset ?? 0;

  settled.forEach((outcome, index) => {
    const center = centers[index];
    if (outcome.status === "rejected") {
      firstFailure ??= outcome.reason;
      failedAreaLabels.push(center.label);
      failedAreaIds.push(center.id);
      return;
    }

    if (outcome.value.page.cursor) streamCursors[center.id] = outcome.value.page.cursor;
    if (outcome.value.page.incomplete) {
      failedAreaLabels.push(center.label);
      failedAreaIds.push(center.id);
    }
    if (outcome.value.page.hasMore) hasMore = true;
    else exhausted.add(center.id);
    offsets[center.id] = outcome.value.page.nextOffset;
    nextOffset = Math.max(nextOffset, outcome.value.page.nextOffset);
    const centerMode: SearchAreaMode = center.searchMode === "boundary" ? "boundary" : "point";

    for (const place of outcome.value.page.results) {
      const key = sourceIdentityKey(place.raw) ?? `${place.provider}:${place.externalId}`;
      const current = merged.get(key);
      const nextDistance = place.distanceKm ?? Number.POSITIVE_INFINITY;
      const currentDistance = current?.distanceKm ?? Number.POSITIVE_INFINITY;
      const matchingAreaLabels = Array.from(
        new Set([...(current?.matchingAreaLabels ?? []), center.label]),
      );
      const matchingAreaIds = Array.from(new Set([...(current?.matchingAreaIds ?? []), center.id]));
      const preferNext =
        !current ||
        (centerMode === "point" && current.nearestAreaSearchMode !== "point") ||
        (centerMode === current.nearestAreaSearchMode && nextDistance < currentDistance);
      const searchEvidence =
        current && searchRelevanceRank(current) < searchRelevanceRank(place)
          ? current.searchEvidence
          : place.searchEvidence;

      if (preferNext) {
        merged.set(key, {
          ...place,
          searchEvidence,
          nearestAreaLabel: center.label,
          nearestAreaId: center.id,
          matchingAreaLabels,
          matchingAreaIds,
          nearestAreaSearchMode: centerMode,
        });
      } else {
        merged.set(key, { ...current, searchEvidence, matchingAreaLabels, matchingAreaIds });
      }
    }
  });

  if (
    firstFailure &&
    centers.length > 0 &&
    merged.size === 0 &&
    failedAreaIds.length === centers.length
  ) {
    throw firstFailure instanceof Error
      ? firstFailure
      : new Error("GEOAPIFY_UNAVAILABLE: Inga områden kunde sökas just nu.");
  }

  const rankedResults = [...merged.values()].sort((a, b) => {
    const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
    const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
    return (
      searchRelevanceRank(a) - searchRelevanceRank(b) ||
      da - db ||
      a.name.localeCompare(b.name, "sv-SE")
    );
  });
  const results: MultiAreaPlaceSuggestion[] = rankedResults.flatMap(
    ({ nearestAreaSearchMode, ...result }) => {
      if (nearestAreaSearchMode === "boundary") return [{ ...result, distanceKm: undefined }];
      if (expandedRadius == null || result.lat == null || result.lng == null) return [result];
      const position = { lat: result.lat, lng: result.lng };
      if (!data.centers.some((center) => distanceKm(center, position) <= expandedRadius)) {
        return [];
      }
      const distances = data.centers
        .map((center) => ({ center, km: distanceKm(center, position) }))
        .sort((left, right) => left.km - right.km);
      const nearest = distances[0];
      const primaryMemberships = distances.filter(
        ({ km }) => km <= (data.radiusKm ?? WIDE_AREA_RADIUS_KM),
      );
      if (primaryMemberships.length > 0) {
        const nearestInside = primaryMemberships[0];
        return [
          {
            ...result,
            nearestAreaId: nearestInside.center.id,
            nearestAreaLabel: nearestInside.center.label,
            distanceKm: nearestInside.km,
            matchingAreaIds: primaryMemberships.map(({ center }) => center.id),
            matchingAreaLabels: primaryMemberships.map(({ center }) => center.label),
          },
        ];
      }
      const fullName = normalizePlaceIdentity(result.name);
      const inputName = normalizePlaceIdentity(nameIntent.query);
      if (
        !fullName.startsWith(inputName) &&
        !matchesSpecificPlaceName(nameIntent.query, result.name)
      ) {
        return [];
      }
      return [
        {
          ...result,
          nearestAreaId: nearest.center.id,
          nearestAreaLabel: nearest.center.label,
          distanceKm: nearest.km,
          matchingAreaIds: [],
          matchingAreaLabels: [],
          searchAreaGroup: "nearby" as const,
        },
      ];
    },
  );
  return {
    results,
    failedAreaLabels,
    failedAreaIds,
    hasMore: hasMore || failedAreaIds.length > 0,
    nextOffset,
    areaOffsets: offsets,
    streamCursors,
    exhaustedAreaIds: [...exhausted],
  };
}

export const geoapifySearchPlacesMulti = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => multiAreaInputSchema.parse(input))
  .handler(({ data }) =>
    withPlaceSearchBudget(
      { requests: data.providerRequestLimit ?? 25, credits: data.providerCreditLimit ?? 40 },
      () => searchProviderAreas(data),
    ),
  );

/** Public place identity only; private group state is projected for this group. */
export const searchPlaceDiscovery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => multiAreaInputSchema.extend({ groupId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) =>
    withPlaceSearchBudget(
      {
        requests: data.providerRequestLimit ?? 25,
        credits: data.providerCreditLimit ?? 40,
      },
      async () => {
        const access = await context.supabase.rpc("get_place_discovery_context_v1", {
          _group_id: data.groupId,
        });
        if (access.error) throw new Error("Gruppen kunde inte verifieras.");
        const intent = resolveDiscoverySearchIntent(
          data.text,
          data.intentMode,
          data.selectedFilter,
        );
        const explicit = (data.text?.trim().length ?? 0) >= 2;
        const internalPromise = (async () => {
          if (!explicit || (data.offset ?? 0) > 0)
            return {
              results: [] as import("./places-provider").PlaceSuggestion[],
              incomplete: false,
            };
          const boundaries = await Promise.allSettled(
            data.centers.map(async (center) => {
              if (center.searchMode !== "boundary") return { center, boundary: null };
              const boundary = center.placeId ? await loadBoundary(center.placeId) : null;
              if (!boundary) throw new Error("Områdesgränsen kunde inte hämtas");
              return { center, boundary };
            }),
          );
          const valid = boundaries.flatMap((outcome) =>
            outcome.status === "fulfilled" ? [outcome.value] : [],
          );
          if (!valid.length) return { results: [], incomplete: true };
          const centers = valid.map(({ center, boundary }) => {
            const points = boundary
              ? boundary.type === "Polygon"
                ? boundary.coordinates.flat()
                : boundary.coordinates.flat(2)
              : [];
            return {
              lat: center.lat,
              lng: center.lng,
              radiusKm: data.radiusKm ?? 50,
              ...(boundary
                ? {
                    bounds: [
                      Math.min(...points.map((p) => p[0])),
                      Math.min(...points.map((p) => p[1])),
                      Math.max(...points.map((p) => p[0])),
                      Math.max(...points.map((p) => p[1])),
                    ],
                  }
                : {}),
            };
          });
          const found =
            data.searchPhase === "recovery"
              ? { data: [], error: null }
              : await context.supabase.rpc("search_canonical_places_v1", {
                  _group_id: data.groupId,
                  _text: intent.kind === "text" ? intent.query : "",
                  _centers: centers,
                  _categories:
                    intent.kind === "category"
                      ? [intent.category]
                      : intent.kind === "food-tag" && intent.tagId === "specialty:fika"
                        ? ["café", "bageri"]
                        : [],
                  _cuisines: canonicalSearchCuisines(intent),
                  _limit: 200,
                });
          if (found.error) return { results: [], incomplete: true };
          const rows = z.array(canonicalPlaceCandidateSchema).parse(found.data);
          let primaryTruncated = rows.length === 200;
          const relatedFilters = canonicalRelatedSearchFilters(intent);
          if (
            data.searchPhase !== "recovery" &&
            (relatedFilters.cuisines.length || relatedFilters.categories.length)
          ) {
            const related = await Promise.resolve(
              context.supabase.rpc("search_canonical_places_v1", {
                _group_id: data.groupId,
                _text: "",
                _centers: centers,
                _categories: relatedFilters.categories,
                _cuisines: relatedFilters.cuisines,
                _limit: 200,
              }),
            ).catch(() => ({
              data: [],
              error: new Error("Relaterade ställen kunde inte hämtas."),
            }));
            if (related.error) primaryTruncated = true;
            else {
              const candidates = z.array(canonicalPlaceCandidateSchema).parse(related.data);
              primaryTruncated ||= candidates.length === 200;
              const seen = new Set(rows.map((row) => row.placeId));
              for (const row of candidates)
                if (!seen.has(row.placeId)) {
                  rows.push(row);
                  seen.add(row.placeId);
                }
            }
          }
          let fuzzyIncomplete = false;
          const fuzzyIds = new Set<string>();
          const fuzzyRadius =
            data.searchPhase !== "complete" &&
            data.centers.every((center) => center.searchMode !== "boundary")
              ? expandedNameRadiusKm(data.radiusKm)
              : null;
          if (
            data.searchPhase !== "primary" &&
            data.searchPhase !== "hints" &&
            intent.kind === "text" &&
            isSpecificPlaceName(intent.query) &&
            !rows.some((row) => matchesSpecificPlaceName(intent.query, row.name))
          ) {
            const fuzzy = await context.supabase.rpc("search_canonical_name_candidates_v1", {
              _group_id: data.groupId,
              _text: intent.query,
              _centers:
                fuzzyRadius == null
                  ? centers
                  : centers.map((center) => ({ ...center, radiusKm: fuzzyRadius })),
            });
            if (fuzzy.error) {
              // Missing migration or a provider/database fault is never a confirmed zero-result.
              fuzzyIncomplete = true;
            } else {
              const seen = new Set(rows.map((row) => row.placeId));
              for (const row of z.array(canonicalPlaceCandidateSchema).parse(fuzzy.data)) {
                if (seen.has(row.placeId)) continue;
                seen.add(row.placeId);
                fuzzyIds.add(row.placeId);
                rows.push(row);
              }
            }
          }
          const results = rows.flatMap((canonical) => {
            if (intent.kind !== "text" && !matchesPlaceSearchIntent(canonical, intent)) return [];

            const matching = valid.filter(({ center, boundary }) =>
              boundary
                ? placeWithinBoundary(canonical, boundary)
                : placeDistanceKm(canonical, center) <=
                  (intent.kind === "text" && matchesSpecificPlaceName(intent.query, canonical.name)
                    ? 50
                    : fuzzyIds.has(canonical.placeId) && fuzzyRadius != null
                      ? fuzzyRadius
                      : (data.radiusKm ?? 50)),
            );
            if (!matching.length) return [];
            const nearest = matching
              .map(({ center, boundary }) => ({
                center,
                boundary,
                distance: placeDistanceKm(canonical, center),
              }))
              .sort((a, b) => a.distance - b.distance)[0];
            return [
              {
                kind: "canonical" as const,
                searchMatchType: fuzzyIds.has(canonical.placeId)
                  ? ("tolerant" as const)
                  : undefined,
                resultKey: `canonical:${canonical.placeId}`,
                externalId: `canonical:${canonical.placeId}`,
                canonical,
                name: canonical.name,
                category: canonical.category,
                cuisines: canonical.cuisines,
                searchEvidence: savedPlaceSearchEvidence(canonical, intent),
                address: canonical.address,
                city: canonical.city,
                area: canonical.area ?? undefined,
                lat: canonical.lat,
                lng: canonical.lng,
                nearestAreaLabel: nearest.center.label,
                nearestAreaId: nearest.center.id,
                matchingAreaLabels: matching.map(({ center }) => center.label),
                matchingAreaIds: matching.map(({ center }) => center.id),
                distanceKm: nearest.boundary ? undefined : nearest.distance,
                searchAreaGroup:
                  !nearest.boundary &&
                  nearest.distance > (data.radiusKm ?? 50) &&
                  (matchesSpecificPlaceName(intent.query, canonical.name) ||
                    fuzzyIds.has(canonical.placeId))
                    ? ("name-outside" as const)
                    : undefined,
              },
            ];
          });
          return {
            results,
            incomplete: primaryTruncated || fuzzyIncomplete || valid.length < data.centers.length,
          };
        })().catch(() => ({ results: [], incomplete: true }));
        const [providerOutcome, internal] = await Promise.all([
          data.searchPhase === "recovery" || data.searchPhase === "hints"
            ? Promise.resolve({
                ok: true as const,
                value: {
                  results: [] as MultiAreaSearchResponse["results"],
                  failedAreaLabels: [] as string[],
                  failedAreaIds: [] as string[],
                  hasMore: false,
                  nextOffset: 0,
                  areaOffsets: {} as Record<string, number>,
                  streamCursors: {} as Record<string, SearchStreamCursor>,
                  exhaustedAreaIds: [] as string[],
                },
              })
            : searchProviderAreas(data)
                .then((value) => ({ ok: true as const, value }))
                .catch(() => ({ ok: false as const })),
          internalPromise,
        ]);
        const page = providerOutcome.ok
          ? providerOutcome.value
          : {
              results: [],
              failedAreaLabels: data.centers.map((c) => c.label),
              hasMore: false,
              nextOffset: data.offset ?? 0,
              areaOffsets: data.areaOffsets ?? {},
              streamCursors: data.streamCursors ?? {},
              exhaustedAreaIds: data.exhaustedAreaIds ?? [],
              failedAreaIds: data.centers.map((c) => c.id),
            };
        // One bounded external recovery after an exhausted primary name search.
        // Strong canonical 50-km results remain available without external expansion.
        const expansionRadius = expandedNameRadiusKm(data.radiusKm);
        const primaryOnly = data.searchPhase === "primary";
        const recoveryEligible =
          data.searchPhase !== "hints" &&
          (data.offset ?? 0) === 0 &&
          (!page.hasMore || page.results.length === 0) &&
          !page.failedAreaIds.length &&
          intent.kind === "text" &&
          isSpecificPlaceName(intent.query) &&
          genericPlaceSearchSuggestions(intent.query, 1).length === 0 &&
          ![...page.results, ...internal.results].some((place) =>
            matchesSpecificPlaceName(intent.query, place.name),
          );
        const nearbyCandidates: typeof page.results = [];
        const typoCandidates: typeof page.results = [];
        // One bounded candidate stage: try a broad-enough name prefix before
        // spending time on Geocoding -> Places verification. All returned
        // identities still come exclusively from Places and the group-scoped RPC.
        if (!primaryOnly && recoveryEligible && intent.kind === "text") {
          const allPoints = data.centers.every((center) => center.searchMode !== "boundary");
          const retrievalRadius = allPoints
            ? (expandedNameRadiusKm(data.radiusKm) ?? data.radiusKm)
            : data.radiusKm;
          const seen = new Set(page.results.map((place) => place.externalId));

          const recordCandidate = (
            candidate: NormalizedPlaceSuggestion,
            centerIndex: number,
            tolerant: boolean,
          ) => {
            if (seen.has(candidate.externalId)) return;
            const center = data.centers[centerIndex];
            const isPointCenter = center.searchMode !== "boundary";
            const distances =
              allPoints && candidate.lat != null && candidate.lng != null
                ? data.centers.map((area) => ({
                    area,
                    km: distanceKm(area, { lat: candidate.lat!, lng: candidate.lng! }),
                  }))
                : [];
            const selectedRadius = data.radiusKm ?? WIDE_AREA_RADIUS_KM;
            const maxRadius = retrievalRadius ?? WIDE_AREA_RADIUS_KM;
            if (allPoints && (!distances.length || distances.every(({ km }) => km > maxRadius)))
              return;
            // In a mixed boundary+point search, the point still uses its selected
            // radius and actual coordinates, not the boundary's provider filter.
            const mixedPointDistance =
              !allPoints && isPointCenter && candidate.lat != null && candidate.lng != null
                ? distanceKm(center, { lat: candidate.lat, lng: candidate.lng })
                : null;
            if (
              !allPoints &&
              isPointCenter &&
              (mixedPointDistance == null || mixedPointDistance > selectedRadius)
            )
              return;
            const primary = allPoints
              ? distances.filter(({ km }) => km <= selectedRadius).map(({ area }) => area)
              : [center];
            const nearest = allPoints
              ? [...distances].sort((left, right) => left.km - right.km)[0]
              : null;
            seen.add(candidate.externalId);
            const normalized = {
              ...candidate,
              nearestAreaLabel: nearest?.area.label ?? center.label,
              nearestAreaId: nearest?.area.id ?? center.id,
              distanceKm: nearest?.km ?? mixedPointDistance ?? candidate.distanceKm,
              matchingAreaLabels: primary.map((area) => area.label),
              matchingAreaIds: primary.map((area) => area.id),
              searchAreaGroup: primary.length ? undefined : ("nearby" as const),
              searchMatchType: tolerant ? ("tolerant" as const) : undefined,
            };
            if (tolerant) typoCandidates.push(normalized);
            else nearbyCandidates.push(normalized);
          };

          // Prefer the documented Geocoding name lookup for specific venues.
          // Trying a 50-result Places prefix first delays a correctly spelled
          // venue even when the provider's Places name index omits that venue.
          // Geocoding is NEVER a venue identity;
          // every selected result must be independently retrieved from Places.
          if (nearbyCandidates.length === 0 && typoCandidates.length === 0) {
            await Promise.allSettled(
              data.centers.map(async (center, centerIndex) => {
                const isPointCenter = center.searchMode !== "boundary";
                const url = new URL("https://api.geoapify.com/v1/geocode/search");
                if (isPointCenter) {
                  // Search by name with a coordinate bias: the area label may be
                  // an address, neighbourhood or a legacy point rather than a city.
                  // Geocoding's circle filter can exclude genuine nearby venues;
                  // the verified result radius is enforced below instead.
                  url.searchParams.set("text", intent.query);
                } else {
                  // Verified boundary selections retain their existing lookup.
                  url.searchParams.set("name", intent.query);
                  url.searchParams.set("filter", "place:" + center.placeId);
                }
                url.searchParams.set("bias", "proximity:" + center.lng + "," + center.lat);
                url.searchParams.set("lang", "sv");
                url.searchParams.set("type", "amenity");
                url.searchParams.set("format", "geojson");
                url.searchParams.set("limit", "10");
                url.searchParams.set("apiKey", readKey());
                const response = await callGeoapify(url);
                let attempts = 0;
                const seenAnchors = new Set<string>();
                for (const feature of (response.features ?? []).slice(0, 10)) {
                  if (!feature || typeof feature !== "object") continue;
                  const props = (feature as GeoapifyFeature).properties;
                  const category = props?.category;
                  const lat = props?.lat;
                  const lng = props?.lon;
                  if (
                    props?.result_type !== "amenity" ||
                    typeof category !== "string" ||
                    !GEOAPIFY_DISCOVERY_CATEGORIES.some(
                      (value) => category === value || category.startsWith(value + "."),
                    ) ||
                    typeof lat !== "number" ||
                    !Number.isFinite(lat) ||
                    typeof lng !== "number" ||
                    !Number.isFinite(lng)
                  )
                    continue;
                  const seed = normalizePlaceFeature(
                    feature as Parameters<typeof normalizePlaceFeature>[0],
                  );
                  if (!seed) continue;
                  const exactSeed = matchesSpecificPlaceName(intent.query, seed.name);
                  const typoSeed = !exactSeed && matchesTypoPlaceName(intent.query, seed.name);
                  if (!exactSeed && !typoSeed) continue;
                  if (
                    isPointCenter &&
                    distanceKm(center, { lat, lng }) > (retrievalRadius ?? WIDE_AREA_RADIUS_KM)
                  )
                    continue;
                  const anchorKey = `${lat.toFixed(6)}:${lng.toFixed(6)}`;
                  if (seenAnchors.has(anchorKey)) continue;
                  seenAnchors.add(anchorKey);
                  const before = nearbyCandidates.length + typoCandidates.length;
                  const verifyPage = (page: PlaceSearchPage) => {
                    for (const place of page.results) {
                      if (
                        isPointCenter &&
                        (place.lat == null ||
                          place.lng == null ||
                          distanceKm({ lat, lng }, { lat: place.lat, lng: place.lng }) > 0.15)
                      )
                        continue;
                      const exact = matchesSpecificPlaceName(intent.query, place.name);
                      const typo = !exact && matchesTypoPlaceName(intent.query, place.name);
                      if (exact || typo) recordCandidate(place, centerIndex, typo);
                    }
                  };
                  const searchAtAnchor = (offset: number) =>
                    searchPlacesAtArea({
                      // Geocoding supplies a position, never a venue identity.
                      // Point verification must omit the broken provider name filter.
                      text: isPointCenter ? undefined : seed.name,
                      lat: isPointCenter ? lat : center.lat,
                      lng: isPointCenter ? lng : center.lng,
                      searchMode: center.searchMode ?? "point",
                      placeId: center.placeId,
                      radiusKm: isPointCenter ? 0.15 : retrievalRadius,
                      limit: 20,
                      offset,
                      allowNameAnchorRecovery: false,
                      nameBias: isPointCenter ? undefined : { lat, lng },
                    });
                  attempts++;
                  const firstPage = await searchAtAnchor(0);
                  verifyPage(firstPage);
                  // Dense blocks can push the exact venue off page one. Fetch at
                  // most one continuation, shared with the second-anchor budget.
                  if (
                    isPointCenter &&
                    firstPage.hasMore &&
                    nearbyCandidates.length + typoCandidates.length === before &&
                    attempts < 2
                  ) {
                    attempts++;
                    verifyPage(await searchAtAnchor(firstPage.nextOffset));
                  }
                  // At most two Places calls per point centre; either page two
                  // or a second plausible anchor, not an unbounded combination.
                  if (
                    nearbyCandidates.length + typoCandidates.length > before ||
                    attempts >= (isPointCenter ? 2 : 3)
                  )
                    break;
                }
              }),
            );
          }

          const prefix = typoProviderSearchSeed(intent.query);
          // Only try a broader (and higher-credit) Places prefix if Geocoding
          // did not yield a verified Places venue. It remains useful for
          // incomplete or misspelled names that Geocoding cannot resolve.
          if (prefix && nearbyCandidates.length === 0 && typoCandidates.length === 0) {
            const candidatePages = await Promise.allSettled(
              data.centers.map((center) =>
                searchPlacesAtArea({
                  text: prefix,
                  lat: center.lat,
                  lng: center.lng,
                  searchMode: center.searchMode ?? "point",
                  placeId: center.placeId,
                  radiusKm: retrievalRadius,
                  limit: 50,
                  offset: 0,
                  allowNameAnchorRecovery: false,
                }),
              ),
            );
            candidatePages.forEach((outcome, centerIndex) => {
              if (outcome.status !== "fulfilled") return;
              for (const candidate of outcome.value.results) {
                const exact = matchesSpecificPlaceName(intent.query, candidate.name);
                const tolerant = !exact && matchesTypoPlaceName(intent.query, candidate.name);
                if (exact || tolerant) recordCandidate(candidate, centerIndex, tolerant);
              }
            });
          }
        }
        const allProviderResults = [
          ...page.results,
          ...nearbyCandidates.slice(0, 3),
          ...typoCandidates.slice(0, 5),
        ];
        const items = allProviderResults.map((place) => {
          const source = JSON.parse(place.raw) as { osmType?: string; osmId?: string };
          return {
            externalId: place.externalId,
            name: place.name,
            category: place.category,
            cuisines: place.cuisines,
            address: place.address,
            area: place.area ?? null,
            city: place.city,
            lat: place.lat ?? null,
            lng: place.lng ?? null,
            osmType: source.osmType ?? null,
            osmId: source.osmId ?? null,
          };
        });
        const matches = items.length
          ? await context.supabase.rpc("match_place_discovery_candidates_v1", {
              _group_id: data.groupId,
              _items: items,
            })
          : { data: [], error: null };
        const reviews = matches.error
          ? []
          : z.array(providerIdentityReviewSchema).parse(matches.data);
        const results: import("./places-provider").PlaceSuggestion[] = [
          ...internal.results,
          ...allProviderResults.map(({ raw: _raw, ...place }) => ({
            ...place,
            kind: "provider" as const,
            resultKey: `provider:geoapify:${place.externalId}`,
            identity: reviews.find((review) => review.providerPlaceId === place.externalId) ?? {
              providerPlaceId: place.externalId,
              providerVersion: "",
              knownPlace: null,
              candidates: [],
              reviewRequired: true,
              identityConflict: false,
            },
          })),
        ];
        return {
          ...page,
          results,
          canonicalIncomplete: internal.incomplete,
          pendingRecovery: primaryOnly && recoveryEligible,
          canConfirm: (access.data as { canConfirm: boolean }).canConfirm,
        };
      },
    ),
  );

/** Geoapify's geocoding place_id is NOT a verified Places identity. */
export interface PlaceNameHint {
  placeId: string;
  name: string;
  address: string;
  city: string;
  area?: string;
  lat: number;
  lng: number;
  nearestAreaLabel: string;
  distanceKm?: number;
  outsideArea: boolean;
}

export interface PlaceNameHintsResponse {
  hints: PlaceNameHint[];
  failedAreaLabels: string[];
}

/** Wider than the user's chosen browse radius, but not an invisible search limit. */
const AUTOCOMPLETE_NEARBY_RADIUS_METERS = 100_000;

const nameHintSchema = multiAreaInputSchema.pick({ centers: true, radiusKm: true }).extend({
  groupId: z.string().uuid(),
  text: z.string().trim().min(3).max(80),
  includeDistant: z.boolean().optional().default(false),
});

function foodAmenity(properties: Record<string, unknown>): boolean {
  if (properties.result_type !== "amenity") return false;
  const categories = [
    ...(Array.isArray(properties.categories) ? properties.categories : []),
    properties.category,
  ];
  return categories.some(
    (category) =>
      typeof category === "string" &&
      GEOAPIFY_DISCOVERY_CATEGORIES.some(
        (allowed) => category === allowed || category.startsWith(allowed + "."),
      ),
  );
}

/**
 * Lightweight candidate retrieval. No Place Details and no Places name fallback
 * while typing; both the provider key and raw responses remain server-side.
 * The existing authenticated discovery RPC supplies private canonical hints.
 */
export const searchPlaceNameHints = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => nameHintSchema.parse(input))
  .handler(async ({ data, context }): Promise<PlaceNameHintsResponse> => {
    const access = await context.supabase.rpc("get_place_discovery_context_v1", {
      _group_id: data.groupId,
    });
    if (access.error) throw new Error("Gruppen kunde inte verifieras.");
    // The name itself may equal a cuisine label (Pizza, Italienskt etc.).
    // Only an explicit filter selection switches the search mode.
    // Bound all cache-miss provider requests across every selected area.
    const response = await withPlaceSearchBudget(
      { requests: 25, credits: 40, timeoutMs: 9_000 },
      async () => {
        const responses = await Promise.allSettled(
          data.centers.map(async (center) => {
            const boundary =
              center.searchMode === "boundary" && center.placeId
                ? await loadBoundary(center.placeId)
                : null;
            if (center.searchMode === "boundary" && !boundary) {
              throw new Error("Sökområdets gräns kunde inte verifieras.");
            }
            const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
            url.searchParams.set("text", data.text);
            url.searchParams.set("type", "amenity");
            url.searchParams.set("format", "geojson");
            url.searchParams.set("lang", "sv");
            url.searchParams.set("limit", "10");
            url.searchParams.set("bias", "proximity:" + center.lng + "," + center.lat);
            if (!data.includeDistant) {
              url.searchParams.set(
                "filter",
                "circle:" + center.lng + "," + center.lat + "," + AUTOCOMPLETE_NEARBY_RADIUS_METERS,
              );
            }
            url.searchParams.set("apiKey", readKey());
            return { center, boundary, features: (await callGeoapify(url)).features ?? [] };
          }),
        );
        if (responses.every((outcome) => outcome.status === "rejected")) {
          throw new Error("Sökförslag kunde inte hämtas. Försök igen.");
        }
        // Keep Geoapify's ranking within each area. Only classify results by
        // the union of chosen search areas; never treat an origin as a filter.
        const areas = responses.flatMap((outcome) =>
          outcome.status === "fulfilled" ? [outcome.value] : [],
        );
        const failedAreaLabels = data.centers.flatMap((center, index) =>
          responses[index].status === "rejected" ? [center.label] : [],
        );
        const unresolvedBoundary = responses.some(
          (outcome, index) =>
            outcome.status === "rejected" && data.centers[index].searchMode === "boundary",
        );
        const unique = new Map<
          string,
          { properties: NonNullable<GeoapifyFeature["properties"]>; providerRank: number }
        >();
        for (const area of areas) {
          for (const [providerRank, feature] of area.features.entries()) {
            const p = (feature as GeoapifyFeature)?.properties;
            if (
              !p ||
              !foodAmenity(p) ||
              typeof p.place_id !== "string" ||
              !p.place_id ||
              typeof p.name !== "string" ||
              !p.name.trim() ||
              typeof p.lat !== "number" ||
              !Number.isFinite(p.lat) ||
              typeof p.lon !== "number" ||
              !Number.isFinite(p.lon)
            )
              continue;
            const existing = unique.get(p.place_id);
            if (!existing || providerRank < existing.providerRank) {
              unique.set(p.place_id, { properties: p, providerRank });
            }
          }
        }
        const radius = data.radiusKm ?? WIDE_AREA_RADIUS_KM;
        const hints = [...unique.values()].map(({ properties: p, providerRank }) => {
          const position = { lat: p.lat as number, lng: p.lon as number };
          const pointAreas = areas
            .filter(({ center }) => center.searchMode !== "boundary")
            .map(({ center }) => ({ center, distanceKm: distanceKm(center, position) }))
            .sort((a, b) => a.distanceKm - b.distanceKm);
          const withinPoint = pointAreas.some(({ distanceKm: distance }) => distance <= radius);
          const withinBoundary = areas.some(
            ({ center, boundary }) =>
              center.searchMode === "boundary" &&
              boundary &&
              placeWithinBoundary(position, boundary),
          );
          const boundaryArea = areas.find(
            ({ center, boundary }) =>
              center.searchMode === "boundary" &&
              boundary &&
              placeWithinBoundary(position, boundary),
          );
          const nearestPoint = pointAreas[0];
          const location = p as Parameters<typeof addressFromGeoapify>[0];
          const hint: PlaceNameHint = {
            placeId: p.place_id as string,
            name: (p.name as string).trim(),
            address: addressFromGeoapify(location, p.name as string),
            city: cityFromGeoapify(location),
            area: areaFromGeoapify(location),
            lat: position.lat,
            lng: position.lng,
            nearestAreaLabel: withinPoint
              ? nearestPoint.center.label
              : (boundaryArea?.center.label ?? nearestPoint?.center.label ?? areas[0].center.label),
            distanceKm: nearestPoint?.distanceKm,
            // If boundary geometry failed, do not misleadingly classify a hit
            // as outside a boundary that could not be checked.
            outsideArea: !withinPoint && !withinBoundary && !unresolvedBoundary,
          };
          return { hint, providerRank };
        });
        return {
          failedAreaLabels,
          hints: hints
            .sort(
              (a, b) =>
                Number(a.hint.outsideArea) - Number(b.hint.outsideArea) ||
                a.providerRank - b.providerRank ||
                (a.hint.distanceKm ?? 0) - (b.hint.distanceKm ?? 0),
            )
            .slice(0, 12)
            .map(({ hint }) => hint),
        };
      },
    );
    return { hints: response.hints, failedAreaLabels: response.failedAreaLabels };
  });

const selectedNameHintSchema = z.object({
  groupId: z.string().uuid(),
  placeId: z.string().trim().min(1).max(240),
  name: z.string().trim().min(2).max(180),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/**
 * Selection is not permission to create/link a place. Resolve the geocoding ID
 * to Place Details, then prove the same OSM object through a nearby Places
 * record before calling the existing group-scoped identity-review RPC.
 */
export const resolvePlaceNameHint = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => selectedNameHintSchema.parse(input))
  .handler(async ({ data, context }): Promise<import("./places-provider").PlaceSuggestion> => {
    const access = await context.supabase.rpc("get_place_discovery_context_v1", {
      _group_id: data.groupId,
    });
    if (access.error) throw new Error("Gruppen kunde inte verifieras.");

    const url = new URL("https://api.geoapify.com/v2/place-details");
    url.searchParams.set("id", data.placeId);
    url.searchParams.set("features", "details");
    url.searchParams.set("lang", "sv");
    url.searchParams.set("apiKey", readKey());
    const details = await callGeoapify(url);
    const verified = (details.features ?? [])
      .map((feature) =>
        normalizePlaceFeature(feature as Parameters<typeof normalizePlaceFeature>[0]),
      )
      .find(
        (place) =>
          place &&
          normalizePlaceIdentity(place.name) === normalizePlaceIdentity(data.name) &&
          place.lat != null &&
          place.lng != null &&
          placeDistanceKm({ lat: place.lat, lng: place.lng }, data) <= 0.15,
      );
    if (!verified) throw new Error("Matstället kunde inte verifieras. Sök igen.");
    const source = JSON.parse(verified.raw) as { osmType?: string; osmId?: string };
    if (!source.osmType || !source.osmId) {
      throw new Error("Matstället saknar verifierbar källidentitet.");
    }

    // A tightly bounded spatial lookup is for strict OSM identity verification,
    // never fuzzy name matching or cross-group source linking.
    let selected: NormalizedPlaceSuggestion | undefined;
    for (const offset of [0, 50]) {
      const search = new URL("https://api.geoapify.com/v2/places");
      search.searchParams.set("categories", GEOAPIFY_DISCOVERY_CATEGORIES.join(","));
      search.searchParams.set("filter", "circle:" + verified.lng + "," + verified.lat + ",150");
      search.searchParams.set("bias", "proximity:" + verified.lng + "," + verified.lat);
      search.searchParams.set("limit", "50");
      if (offset) search.searchParams.set("offset", String(offset));
      search.searchParams.set("lang", "sv");
      search.searchParams.set("apiKey", readKey());
      const page = await callGeoapify(search);
      selected =
        (page.features ?? [])
          .map((feature) =>
            normalizePlaceFeature(feature as Parameters<typeof normalizePlaceFeature>[0]),
          )
          .find((place) => {
            if (
              !place ||
              place.lat == null ||
              place.lng == null ||
              placeDistanceKm(
                { lat: place.lat, lng: place.lng },
                {
                  lat: verified.lat!,
                  lng: verified.lng!,
                },
              ) > 0.15
            )
              return false;
            const next = JSON.parse(place.raw) as { osmType?: string; osmId?: string };
            return source.osmType === next.osmType && source.osmId === next.osmId;
          }) ?? undefined;
      if (selected || (page.features?.length ?? 0) < 50) break;
    }
    if (!selected) throw new Error("Matställets identitet kunde inte bekräftas.");

    const sourceDetails = JSON.parse(selected.raw) as { osmType?: string; osmId?: string };
    const reviewed = await context.supabase.rpc("match_place_discovery_candidates_v1", {
      _group_id: data.groupId,
      _items: [
        {
          externalId: selected.externalId,
          name: selected.name,
          category: selected.category,
          cuisines: selected.cuisines,
          address: selected.address,
          area: selected.area ?? null,
          city: selected.city,
          lat: selected.lat ?? null,
          lng: selected.lng ?? null,
          osmType: sourceDetails.osmType ?? null,
          osmId: sourceDetails.osmId ?? null,
        },
      ],
    });
    // Never convert an identity-check failure to an unreviewed "safe" result.
    if (reviewed.error) throw new Error("Matstället kunde inte kontrolleras mot gruppen.");
    const review = z
      .array(providerIdentityReviewSchema)
      .parse(reviewed.data)
      .find((item) => item.providerPlaceId === selected.externalId);
    if (!review) throw new Error("Matstället kunde inte identitetskontrolleras.");

    const { raw: _raw, ...result } = selected;
    return {
      ...result,
      kind: "provider",
      resultKey: "provider:geoapify:" + selected.externalId,
      identity: review,
    };
  });

/** Final read-only check at the selected address, never a provider write authority. */
export const findNearbyPlacesForManualFallback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        groupId: z.string().uuid(),
        name: z.string().trim().min(2).max(120),
        address: z.string().max(500),
        city: z.string().max(200),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc("get_place_discovery_context_v1", {
      _group_id: data.groupId,
    });
    if (access.error) throw new Error("Gruppen kunde inte verifieras.");
    const intent = resolvePlaceSearchIntent(data.name);
    if (intent.kind !== "text" || !matchesSpecificPlaceName(data.name, data.name)) return [];
    // Isolated from the previous search radius. Every candidate is later fetched
    // again by resolveProviderPlace before any identity write.
    try {
      const page = await searchProviderAreas({
        text: data.name,
        radiusKm: 1,
        centers: [
          { ...data, id: "manual-selected-location", label: data.address, searchMode: "point" },
        ],
        limit: 50,
        offset: 0,
      });
      return manualFallbackProviderCandidates(data, page.results).map(
        ({ raw: _raw, ...place }) => ({ ...place, provider: "geoapify" as const }),
      );
    } catch {
      return [];
    }
  });

export const saveFirstSearchArea = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        groupId: z.string().uuid(),
        text: z.string().trim().min(2).max(120),
        sourceId: z.string().min(1).max(240),
        placeId: z.string().min(1).max(240),
        mode: searchModeSchema,
        radius: radiusSchema,
        expectedRadius: z.number().int().min(1).max(50),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc("get_place_discovery_context_v1", {
      _group_id: data.groupId,
    });
    if (access.error || !access.data) throw new Error("Gruppen kunde inte verifieras.");
    // Re-run the original provider query. A resolved boundary may have a different ID.
    const row = (await lookupAreaSuggestions({ text: data.text, limit: 6 })).find(
      (x) => x.placeId === data.sourceId,
    );
    if (!row) return { status: "changed" as const };
    const { resolveSearchAreaBoundary: verifyBoundary } =
      await import("./geoapify-boundaries.functions");
    const { isBroadAdministrativeSearchArea } = await import("./search-areas");
    const resolved = await verifyBoundary({
      placeId: row.placeId,
      label: row.primaryLabel || row.label,
      resultType: row.resultType,
    });
    const placeId = resolved.boundaryPlaceId ?? row.placeId;
    if (
      placeId !== data.placeId ||
      resolved.searchMode !== data.mode ||
      (data.mode === "point" &&
        (data.radius === null || isBroadAdministrativeSearchArea(row.resultType, row.label))) ||
      (data.mode === "boundary" && (!resolved.boundary || data.radius !== null))
    )
      return { status: "changed" as const };
    const area = {
      label: row.label,
      lat: row.lat,
      lng: row.lng,
      placeId,
      searchMode: resolved.searchMode,
      resultType: row.resultType ?? null,
    };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: id, error } = await supabaseAdmin.rpc("save_first_search_area_v1", {
      _group_id: data.groupId,
      _actor: context.userId,
      _area: area,
      _radius: data.radius as number,
      _expected_radius: data.expectedRadius,
    });
    if (error) throw new Error("Kunde inte spara sökområdet.");
    return id ? { status: "saved" as const, id } : { status: "conflict" as const };
  });
