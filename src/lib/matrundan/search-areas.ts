import type { PlaceSuggestion } from "./places-provider";
import type { SearchArea, SearchAreaMode, SearchRadiusKm } from "./types";

export const SEARCH_RADIUS_OPTIONS = [
  1, 2, 3, 5, 10, 25, 50,
] as const satisfies readonly SearchRadiusKm[];

const BROAD_ADMINISTRATIVE_RESULT_TYPES = new Set([
  "county",
  "state",
  "country",
  "municipality",
  "region",
]);
const BOUNDARY_ELIGIBLE_RESULT_TYPES = new Set([
  "municipality",
  "county",
  "state",
  "region",
  "city",
  "town",
  "village",
  "locality",
  "suburb",
  "district",
  "neighbourhood",
  "quarter",
]);
const BROAD_ADMINISTRATIVE_LABEL =
  /(^region\s|\s(?:kommun|län|region|municipality|county|state|country)$)/iu;

export function isSearchRadiusKm(value: number): value is SearchRadiusKm {
  return (SEARCH_RADIUS_OPTIONS as readonly number[]).includes(value);
}

export function searchAreaMode(area: Pick<SearchArea, "searchMode">): SearchAreaMode {
  return area.searchMode === "boundary" ? "boundary" : "point";
}

export function isBoundarySearchArea(area: Pick<SearchArea, "searchMode">): boolean {
  return searchAreaMode(area) === "boundary";
}

export function isBoundaryEligibleResultType(resultType?: string): boolean {
  return BOUNDARY_ELIGIBLE_RESULT_TYPES.has(resultType?.trim().toLowerCase() ?? "");
}

/**
 * Identifierar geografiska träffar som inte får behandlas som ett vanligt
 * punktcentrum. De får däremot väljas när Geoapify först har verifierat en
 * boundary och sökområdet därför får searchMode=boundary.
 */
export function isBroadAdministrativeSearchArea(resultType?: string, label?: string): boolean {
  const normalizedType = resultType?.trim().toLowerCase() ?? "";
  if (BROAD_ADMINISTRATIVE_RESULT_TYPES.has(normalizedType)) return true;

  const localName = label?.split(",")[0]?.trim() ?? "";
  return BROAD_ADMINISTRATIVE_LABEL.test(localName);
}

export function shortSearchAreaLabel(label: string): string {
  const first = label
    .split(",")
    .map((part) => part.trim())
    .find(Boolean);
  return first || label.trim() || "Område";
}

export interface SavedFirstSearchArea {
  placeId: string;
  /** null for a boundary area, which is saved without radius. */
  radius: SearchRadiusKm | null;
}

/** True while the current selection is exactly the first area the user saved. */
export function matchesSavedFirstSearchArea(
  activeAreas: Pick<SearchArea, "placeId">[],
  radiusKm: SearchRadiusKm,
  saved: SavedFirstSearchArea | null,
): boolean {
  if (!saved || activeAreas.length !== 1 || activeAreas[0].placeId !== saved.placeId) return false;
  return saved.radius === null || saved.radius === radiusKm;
}

export function verifiedSearchAreas(areas: SearchArea[] | undefined): SearchArea[] {
  return (areas ?? []).filter(
    (area) =>
      area.provider === "geoapify" &&
      area.placeId.trim().length > 0 &&
      Number.isFinite(area.lat) &&
      Number.isFinite(area.lng),
  );
}

export interface AreaSearchResult {
  areaId: string;
  areaLabel: string;
  results: PlaceSuggestion[];
}

export function mergeAreaSearchResults(
  searches: AreaSearchResult[],
  limit = 50,
): PlaceSuggestion[] {
  const merged = new Map<string, PlaceSuggestion>();

  for (const search of searches) {
    for (const suggestion of search.results) {
      const key = `${suggestion.provider ?? "unknown"}:${suggestion.externalId}`;
      const current = merged.get(key);
      const labels = new Set([
        ...(current?.matchingAreaLabels ?? []),
        ...(suggestion.matchingAreaLabels ?? []),
        search.areaLabel,
      ]);
      const nextDistance = suggestion.distanceKm ?? Number.POSITIVE_INFINITY;
      const currentDistance = current?.distanceKm ?? Number.POSITIVE_INFINITY;
      const useSuggestion = !current || nextDistance < currentDistance;
      const base = useSuggestion ? suggestion : current;

      merged.set(key, {
        ...base,
        nearestAreaLabel:
          useSuggestion || !current?.nearestAreaLabel
            ? (suggestion.nearestAreaLabel ?? search.areaLabel)
            : current.nearestAreaLabel,
        matchingAreaLabels: [...labels],
      });
    }
  }

  return [...merged.values()]
    .sort((a, b) => {
      const distance =
        (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY);
      return distance || a.name.localeCompare(b.name, "sv-SE");
    })
    .slice(0, Math.max(0, limit));
}
