import { normalizeOccasionClassification } from "./occasions";
import type { Occasion, ReviewModel, VisibleReview } from "./types";

export type { ReviewModel } from "./types";

export interface ReviewDimensionValues {
  taste: number;
  service: number;
  value: number;
  atmosphere?: number | null;
}

export function reviewModelForContext({
  isTakeaway,
  occasions,
}: {
  isTakeaway: boolean;
  occasions: readonly Occasion[];
}): ReviewModel | null {
  if (isTakeaway) return "food_v1_takeaway";

  const normalized = normalizeOccasionClassification(occasions);
  if (normalized.length === 0) return null;
  if (normalized.includes("avslappnat") || normalized.includes("middag")) {
    return "food_v1_atmosphere";
  }
  return "food_v1_quick";
}

export function reviewModelIncludesAtmosphere(model: ReviewModel | null | undefined): boolean {
  return model === "food_v1_atmosphere";
}

export type ReviewRatingKey = "taste" | "service" | "value" | "atmosphere";
export type ReviewRatings = Record<ReviewRatingKey, number>;

export const EMPTY_REVIEW_RATINGS: ReviewRatings = {
  taste: 0,
  service: 0,
  value: 0,
  atmosphere: 0,
};

/** Delbetygen som modellen använder, i den ordning de visas. */
export function reviewRatingKeys(model: ReviewModel | null | undefined): ReviewRatingKey[] {
  if (!reviewModelUsesDetailedRatings(model)) return [];
  return reviewModelIncludesAtmosphere(model)
    ? ["taste", "service", "value", "atmosphere"]
    : ["taste", "service", "value"];
}

export function filledReviewRatings(
  model: ReviewModel | null | undefined,
  ratings: ReviewRatings,
): number {
  return reviewRatingKeys(model).filter((key) => ratings[key] > 0).length;
}

/**
 * Typerna ett sparat omdöme kan visas med. Modellen är låst när omdömet skrivs,
 * medan ställets typ kan ha ändrats sedan dess. Bara en typ som stämmer med
 * modellen visas; annars är listan tom hellre än missvisande.
 */
export function reviewModelOccasions(
  model: ReviewModel | null | undefined,
  placeOccasions: readonly Occasion[],
): Occasion[] {
  if (model === "food_v1_quick") return ["snabbt"];
  if (model !== "food_v1_atmosphere") return [];
  return reviewModelForContext({ isTakeaway: false, occasions: placeOccasions }) === model
    ? normalizeOccasionClassification(placeOccasions)
    : [];
}

export function reviewModelUsesDetailedRatings(model: ReviewModel | null | undefined): boolean {
  return model != null && model !== "food_v0_overall";
}

/**
 * Modellbyten sker aldrig automatiskt. En befintlig tredimensionell review får
 * bara kompletteras när dagens kontext uttryckligen använder Atmosfär.
 *
 * Det täcker både historiska reviews och senare rättelser av Passar för eller
 * Hämtmat, utan att skriva om reviews vars ursprungliga modell fortfarande är
 * relevant.
 */
export function canUpgradeReviewModelWithAtmosphere(
  storedModel: ReviewModel | null | undefined,
  currentModel: ReviewModel | null | undefined,
): boolean {
  return (
    (storedModel === "food_v0_3d" ||
      storedModel === "food_v1_quick" ||
      storedModel === "food_v1_takeaway") &&
    currentModel === "food_v1_atmosphere"
  );
}

/**
 * Reviewmodellen lagras historiskt på reviewn, men Hämtmat är ett korrigerbart
 * faktum på besöket. När ett befintligt matomdöme i efterhand markeras som
 * Hämtmat blir därför den aktiva modellen tredimensionell utan att den lagrade
 * modellen eller Atmosfärsvärdet skrivs om.
 *
 * Om Hämtmat senare tas bort återgår reviewn till sin lagrade modell. En review
 * som skapades som Hämtmat får däremot inte Atmosfär fabricerad när markeringen
 * tas bort; dess lagrade food_v1_takeaway-modell ligger kvar tills en framtida
 * uttrycklig omvärdering kompletterar modellen.
 */
export function effectiveReviewModel(
  storedModel: ReviewModel | null | undefined,
  isTakeaway: boolean,
): ReviewModel | null {
  if (!storedModel) return null;
  if (storedModel === "food_v0_overall") return storedModel;
  return isTakeaway ? "food_v1_takeaway" : storedModel;
}

export function effectiveReviewOverall(
  review: {
    overall?: number | null;
    taste?: number | null;
    value?: number | null;
    service?: number | null;
    atmosphere?: number | null;
    reviewModel?: ReviewModel | null;
  },
  isTakeaway: boolean,
): number | null {
  if (!review.reviewModel || review.reviewModel === "food_v0_overall") {
    return review.overall ?? null;
  }
  return deriveReviewOverall(effectiveReviewModel(review.reviewModel, isTakeaway), {
    taste: review.taste ?? 0,
    value: review.value ?? 0,
    service: review.service ?? 0,
    atmosphere: review.atmosphere ?? 0,
  });
}

/** Completeness follows the stored model, even when a group hides the rating. */
export function hasCompleteVisitRating(review: VisibleReview): boolean {
  const overall = effectiveReviewOverall(review, false);
  return overall != null && overall >= 1 && overall <= 5;
}

function isWholeStar(value: number | null | undefined): value is number {
  return value != null && Number.isInteger(value) && value >= 1 && value <= 5;
}

export function reviewRatingsComplete(
  model: ReviewModel | null | undefined,
  ratings: ReviewDimensionValues,
): boolean {
  if (!reviewModelUsesDetailedRatings(model)) return false;
  if (!isWholeStar(ratings.taste) || !isWholeStar(ratings.service) || !isWholeStar(ratings.value)) {
    return false;
  }
  return !reviewModelIncludesAtmosphere(model) || isWholeStar(ratings.atmosphere);
}

export function deriveReviewOverall(
  model: ReviewModel | null | undefined,
  ratings: ReviewDimensionValues,
): number | null {
  if (!reviewRatingsComplete(model, ratings) || !model) return null;
  const values = [ratings.taste, ratings.service, ratings.value];
  if (reviewModelIncludesAtmosphere(model)) values.push(ratings.atmosphere as number);
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.round((average + Number.EPSILON) * 100) / 100;
}
