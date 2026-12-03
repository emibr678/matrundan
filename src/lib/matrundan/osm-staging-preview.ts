/** Staging-only hybrid search. OSM evidence is never saved as place metadata. */
import { searchConceptById } from "./search-catalogue";
import { rankNewPlaceSearchPage } from "./place-search-pagination";
import type { PlaceSuggestion } from "./places-provider";
import type { PlaceCategory } from "./types";

export function osmPreviewKey(row: {
  osmType: "node" | "way" | "relation";
  osmId: number;
}): string {
  return row.osmType + ":" + row.osmId;
}

export function osmCategory(row: { amenity?: string | null; shop?: string | null }): PlaceCategory {
  if (row.shop === "bakery") return "bageri";
  if (row.amenity === "cafe") return "café";
  if (row.amenity === "fast_food") return "snabbmat";
  if (row.amenity === "pub" || row.amenity === "bar" || row.amenity === "biergarten") return "pub";
  return "restaurang";
}

/** A selection epoch cannot become current again when the search key repeats. */
export function createOsmSelectionGuard() {
  let epoch = 0;
  return {
    begin: () => ++epoch,
    invalidate: () => {
      epoch++;
    },
    isCurrent: (attempt: number) => epoch === attempt,
  };
}

/** The verified provider ID, not the unverified OSM row, owns group visibility. */
export async function resolveOsmSelectionIfCurrent(
  resolve: () => Promise<PlaceSuggestion>,
  checkHidden: (confirmed: PlaceSuggestion) => Promise<boolean>,
  isCurrent: () => boolean,
): Promise<{ confirmed: PlaceSuggestion; hidden: boolean } | null> {
  const confirmed = await resolve();
  if (!isCurrent()) return null;
  const hidden = await checkHidden(confirmed);
  if (!isCurrent()) return null;
  return { confirmed, hidden };
}

export function isHiddenOsmAlias(
  result: Pick<PlaceSuggestion, "searchIdentityKey">,
  aliases: Readonly<Record<string, string>>,
  hiddenKeys: ReadonlySet<string>,
): boolean {
  const key = result.searchIdentityKey;
  return Boolean(key && hiddenKeys.has(aliases[key]));
}

export function osmSearchEvidenceLabel(suggestion: PlaceSuggestion): string {
  if (suggestion.searchEvidence?.kind === "association") {
    const related = searchConceptById(suggestion.searchEvidence.relatedId ?? "");
    return related
      ? `Möjlig koppling: ${related.label} (inte verifierad meny)`
      : "Möjlig koppling (inte verifierad meny)";
  }
  return "Direkt taggat i OSM (inte verifierad meny)";
}

/** Stable OSM type+ID only; never fuzzy-name or coordinate matching. */
export function mergeOsmPreviewPages(
  current: PlaceSuggestion[],
  incoming: PlaceSuggestion[],
): PlaceSuggestion[] {
  const seen = new Set(current.map((item) => item.externalId));
  return [
    ...current,
    ...incoming.filter((item) => {
      if (seen.has(item.externalId)) return false;
      seen.add(item.externalId);
      return true;
    }),
  ];
}

/** One mixed list. Only exact OSM object identity may deduplicate.
 * Geoapify retains the canonical write path after identity verification.
 */
export function mergeHybridPreviewResults(
  geoapify: PlaceSuggestion[],
  osm: PlaceSuggestion[],
  query: string,
): PlaceSuggestion[] {
  const merged = new Map<string, PlaceSuggestion>();
  for (const result of geoapify) {
    const key =
      result.searchIdentityKey ?? (result.provider ?? "unknown") + ":" + result.externalId;
    merged.set(key, result);
  }
  for (const result of osm) {
    const key = result.searchIdentityKey ?? "openstreetmap:" + result.externalId;
    const existing = merged.get(key);
    if (!existing) {
      // Unnamed OSM objects cannot be useful standalone discovery candidates.
      // Keep the raw cursor and exact overlap evidence for a named Geoapify row.
      if (!result.name.trim() || result.name === "Matställe utan namn") continue;
      merged.set(key, result);
      continue;
    }
    // Keep Geoapify's server-reviewed identity and addable action intact.
    // OSM provides only ephemeral search evidence, not persisted cuisines.
    if (existing.provider !== "openstreetmap") {
      const closer =
        result.distanceKm != null &&
        (existing.distanceKm == null || result.distanceKm < existing.distanceKm);
      merged.set(key, {
        ...existing,
        ...(closer
          ? {
              distanceKm: result.distanceKm,
              nearestAreaId: result.nearestAreaId,
              nearestAreaLabel: result.nearestAreaLabel,
            }
          : {}),
        matchingAreaIds: [
          ...new Set([...(existing.matchingAreaIds ?? []), ...(result.matchingAreaIds ?? [])]),
        ],
        matchingAreaLabels: [
          ...new Set([
            ...(existing.matchingAreaLabels ?? []),
            ...(result.matchingAreaLabels ?? []),
          ]),
        ],
        searchEvidence:
          existing.searchEvidence?.kind === "association" &&
          result.searchEvidence &&
          result.searchEvidence.kind !== "association"
            ? result.searchEvidence
            : (existing.searchEvidence ?? result.searchEvidence),
      });
    }
  }
  return rankNewPlaceSearchPage([...merged.values()], query);
}

/** Keep previously displayed rows in place when a provider page arrives later.
 * A fresh first search is still globally relevance-ranked by mergeHybridPreviewResults.
 */
export function retainHybridPreviewOrder(
  previous: PlaceSuggestion[],
  next: PlaceSuggestion[],
): PlaceSuggestion[] {
  const keyOf = (row: PlaceSuggestion) =>
    row.searchIdentityKey ?? (row.provider ?? "unknown") + ":" + row.externalId;
  const nextByKey = new Map(next.map((row) => [keyOf(row), row]));
  const seen = new Set(previous.map(keyOf));
  return [
    ...previous.flatMap((row) => {
      const updated = nextByKey.get(keyOf(row));
      return updated ? [updated] : [];
    }),
    ...next.filter((row) => !seen.has(keyOf(row))),
  ];
}
