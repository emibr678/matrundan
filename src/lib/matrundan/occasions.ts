import { OCCASION_LABEL, OCCASION_VALUES, type Occasion, type Place } from "@/lib/matrundan/types";

export interface PlaceRating {
  overall: number;
  count: number;
  /** Antal unika verkliga besök som faktiskt bidrar med minst ett synligt omdöme. */
  visitCount?: number;
}

export interface RankedOccasionPlace {
  place: Place;
  rating: PlaceRating;
  rank: number;
}

export function normalizeOccasionClassification(value: readonly unknown[]): Occasion[] {
  const selected = new Set(
    value.filter(
      (item): item is Occasion =>
        typeof item === "string" && OCCASION_VALUES.includes(item as Occasion),
    ),
  );

  return OCCASION_VALUES.filter((occasion) => selected.has(occasion)).slice(0, 2);
}

/**
 * Typ av upplevelse som följer med när ett besök läggs till i fler grupper:
 * gruppen det delas från ger sin klassificering till mål som saknar typ.
 * Ingen giltig klassificering ger inget att skicka (#577).
 */
export function inheritedShareExperience(
  value: readonly unknown[] | null | undefined,
): Occasion[] | undefined {
  const occasions = normalizeOccasionClassification(value ?? []);
  return occasions.length > 0 ? occasions : undefined;
}

export function toggleOccasionSelection(
  value: readonly Occasion[],
  occasion: Occasion,
): Occasion[] {
  const selected = normalizeOccasionClassification(value);
  if (selected.includes(occasion)) {
    return selected.filter((item) => item !== occasion);
  }
  if (selected.length >= 2) return selected;
  return normalizeOccasionClassification([...selected, occasion]);
}

/** Rubriken i steget där gruppens Typ av upplevelse väljs (Issue #577). */
export function occasionClassificationHeading(placeName: string): string {
  return `Vilken sorts matupplevelse är ${placeName} för er?`;
}

export function occasionClassificationIntro(groupName: string | undefined): string {
  return `Ingen i gruppen har valt ännu. Välj en typ – eller två om båda passar. Valet sparas för ${
    groupName?.trim() || "gruppen"
  } och går att ändra senare.`;
}

/**
 * Texten när någon annan hann välja Typ av upplevelse först (Issue #577).
 * Null när valet gäller som det är.
 */
export function classificationConflictNotice(
  chosen: readonly Occasion[],
  effective: readonly Occasion[],
): string | null {
  const mine = normalizeOccasionClassification(chosen);
  const applies = normalizeOccasionClassification(effective);
  if (applies.length === 0) return null;
  if (mine.length === applies.length && mine.every((occasion, i) => occasion === applies[i])) {
    return null;
  }
  return `Någon i gruppen valde nyss ${applies.map((occasion) => OCCASION_LABEL[occasion]).join(" och ")}.`;
}

/** @deprecated Använd normalizeOccasionClassification; valens ordning har ingen produktsemantik. */
export function primaryOccasion(value: readonly Occasion[]): Occasion | undefined {
  return normalizeOccasionClassification(value)[0];
}

/** @deprecated Använd normalizeOccasionClassification; valens ordning har ingen produktsemantik. */
export function secondaryOccasion(value: readonly Occasion[]): Occasion | undefined {
  return normalizeOccasionClassification(value)[1];
}

/** @deprecated Använd ett direkt flerval och normalizeOccasionClassification. */
export function occasionClassification(first: Occasion | undefined, second?: Occasion): Occasion[] {
  return normalizeOccasionClassification([first, second]);
}

function rankRatedPlaces(
  places: readonly Place[],
  ratingOf: (placeId: string) => PlaceRating,
  limit: number,
): RankedOccasionPlace[] {
  const sorted = places
    .filter((place) => place.collectionStatus !== "archived")
    .map((place) => ({ place, rating: ratingOf(place.id) }))
    .filter(({ rating }) => rating.count > 0)
    .sort(
      (a, b) =>
        b.rating.overall - a.rating.overall ||
        (b.rating.visitCount ?? 0) - (a.rating.visitCount ?? 0) ||
        b.rating.count - a.rating.count ||
        a.place.name.localeCompare(b.place.name, "sv"),
    );

  let previousScore: number | undefined;
  let previousRank = 0;
  return sorted.slice(0, limit).map((item, index) => {
    const rank =
      previousScore != null && item.rating.overall === previousScore ? previousRank : index + 1;
    previousScore = item.rating.overall;
    previousRank = rank;
    return { ...item, rank };
  });
}

export function rankPlacesOverall(
  places: readonly Place[],
  ratingOf: (placeId: string) => PlaceRating,
  limit = 3,
): RankedOccasionPlace[] {
  return rankRatedPlaces(places, ratingOf, limit);
}

export function rankPlacesForOccasions(
  places: readonly Place[],
  occasions: readonly Occasion[],
  ratingOf: (placeId: string) => PlaceRating,
  limit = 3,
): RankedOccasionPlace[] {
  const selected = OCCASION_VALUES.filter((occasion) => occasions.includes(occasion));
  if (selected.length === 0) return rankRatedPlaces(places, ratingOf, limit);

  return rankRatedPlaces(
    places.filter((place) => {
      const placeOccasions = normalizeOccasionClassification(place.occasions);
      return selected.some((occasion) => placeOccasions.includes(occasion));
    }),
    ratingOf,
    limit,
  );
}

export function rankPlacesForOccasion(
  places: readonly Place[],
  occasion: Occasion,
  ratingOf: (placeId: string) => PlaceRating,
  limit = 3,
): RankedOccasionPlace[] {
  return rankPlacesForOccasions(places, [occasion], ratingOf, limit);
}
