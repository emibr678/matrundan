// Temporary, staging-only experiment for Issue #528. Remove with the diagnostic branch.
export const probeTrials = ["A1", "B1", "A2", "B2", "A3", "B3", "B-or", "B-split", "B-small"] as const;
export type SearchProbeTrial = (typeof probeTrials)[number];
export type CataloguePolicy = "full" | "defer-initial-metadata";

export function probeHost(host: string) {
  return /^(feature-adaptive-search-probe-528|[a-f0-9]{8})-staging\.matrundan\.workers\.dev$/.test(
    host,
  );
}

// Generation 2 and its source timestamp were checked against staging on 7 Dec.
export function probeGenerationIsFresh(generation: number | undefined, now = Date.now()) {
  return generation === 2 && now < Date.parse("2026-12-13T21:21:19Z");
}

export function probeScope(
  filter: string | null | undefined,
  areas: readonly { lat: number; lng: number; searchMode?: string }[],
  radiusKm: number | null,
) {
  return (
    filter === "specialty:ramen" &&
    radiusKm === 5 &&
    areas.length === 1 &&
    areas[0].searchMode !== "boundary" &&
    Math.abs(areas[0].lat - 59.3293) <= 0.009 &&
    Math.abs(areas[0].lng - 18.0686) <= 0.017
  );
}
