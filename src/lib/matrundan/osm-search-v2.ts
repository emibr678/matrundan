import { z } from "zod";
import { normalizeProviderFoodTags } from "./food-tags";
import { osmSearchCriteria } from "./osm-search-catalogue";
import { searchConceptById } from "./search-catalogue";
import { osmCategory, osmPreviewKey } from "./osm-staging-preview";
import type { PlaceSuggestion } from "./places-provider";
import type { SearchArea } from "./types";

export function isOsmCatalogueFilter(id: string | null | undefined): id is string {
  return Boolean(
    id && searchConceptById(id)?.surface === "main" && osmSearchCriteria(id, "direct").length,
  );
}

export const osmCatalogueFilterSchema = z.string().min(1).max(120).refine(isOsmCatalogueFilter);
export const osmCatalogueCursorSchema = z.object({
  g: z.number().int().positive(),
  s: z.string().regex(/^[0-9a-f]{32}$/),
  r: z.union([z.literal(0), z.literal(1)]),
  d: z.number().finite().nonnegative().max(21_000_000),
  t: z.enum(["node", "way", "relation"]),
  i: z.number().int().positive().safe(),
});
const rowSchema = z.object({
  osmType: z.enum(["node", "way", "relation"]),
  osmId: z.number().int().positive().safe(),
  name: z.string(),
  amenity: z.string().nullable(),
  shop: z.string().nullable(),
  cuisine: z.string().nullable(),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  distanceM: z.number().finite().nonnegative().nullable(),
  nearestAreaId: z.string().min(1).max(120),
  matchingAreaIds: z.array(z.string().min(1).max(120)).min(1).max(5),
  matchConceptId: z.string().min(1).max(120),
  matchPhase: z.enum(["direct", "related"]),
});

export const osmCatalogueResponseSchema = z
  .object({
    status: z.enum(["ok", "not_loaded"]),
    generation: z.number().int().positive().optional(),
    results: z.array(rowSchema).max(20),
    hasMore: z.boolean(),
    cursor: osmCatalogueCursorSchema.nullable().optional(),
  })
  .superRefine((page, ctx) => {
    if (
      (page.status === "ok" && !page.generation) ||
      (page.hasMore && !page.cursor) ||
      (page.cursor && page.cursor.g !== page.generation) ||
      (page.status === "not_loaded" && (page.hasMore || page.results.length))
    )
      ctx.addIssue({ code: "custom", message: "Ofullständigt svar från OSM-indexet." });
  });

export type OsmCatalogueResponse = z.infer<typeof osmCatalogueResponseSchema>;
export type OsmCatalogueCursor = z.infer<typeof osmCatalogueCursorSchema>;
export type OsmCatalogueRow = z.infer<typeof rowSchema>;

/** Map only ephemeral search evidence. Saved place facts still come from Geoapify. */
export function osmCatalogueSuggestion(
  row: OsmCatalogueRow,
  filterId: string,
  areas: Pick<SearchArea, "id" | "label" | "searchMode">[],
): PlaceSuggestion {
  const concept = searchConceptById(filterId);
  if (
    (!concept && filterId !== "map:all") ||
    !osmSearchCriteria(filterId, row.matchPhase).some(
      (criterion) => criterion.conceptId === row.matchConceptId,
    )
  )
    throw new Error("OSM-indexet returnerade ett oväntat sökbegrepp.");
  const matching = row.matchingAreaIds.map((id) => areas.find((area) => area.id === id));
  const nearest = matching.find((area) => area?.id === row.nearestAreaId);
  if (
    !nearest ||
    matching.some((area) => !area) ||
    (nearest.searchMode === "boundary" && row.distanceM !== null) ||
    (nearest.searchMode !== "boundary" && row.distanceM === null)
  )
    throw new Error("OSM-indexet returnerade ett oväntat sökområde.");
  return {
    kind: "provider",
    provider: "openstreetmap",
    externalId: osmPreviewKey(row),
    resultKey: "provider:openstreetmap:" + osmPreviewKey(row),
    searchIdentityKey: "osm:" + osmPreviewKey(row),
    name: row.name.trim(),
    category: osmCategory(row),
    address: "",
    city: "",
    cuisines: normalizeProviderFoodTags(row.cuisine?.split(/[;,]/) ?? []),
    lat: row.lat,
    lng: row.lng,
    ...(row.distanceM === null ? {} : { distanceKm: row.distanceM / 1000 }),
    nearestAreaId: nearest.id,
    nearestAreaLabel: nearest.label,
    matchingAreaIds: row.matchingAreaIds,
    matchingAreaLabels: matching.map((area) => area!.label),
    searchEvidence:
      row.matchPhase === "related"
        ? { intentId: filterId, kind: "association", relatedId: row.matchConceptId }
        : {
            intentId: filterId,
            kind: concept?.profile
              ? "profile"
              : concept?.family
                ? "family"
                : concept?.kind === "category"
                  ? "category"
                  : "metadata",
          },
  };
}
