import {
  effectiveReviewModel,
  effectiveReviewOverall,
  reviewModelIncludesAtmosphere,
} from "./review-model";
import type { Visit } from "./types";

export interface PlaceRatingAspects {
  taste: number;
  value: number;
  service: number;
  atmosphere: number;
}

type AspectKey = keyof PlaceRatingAspects;

/**
 * Gruppens betyg per del för ett ställe, från synliga omdömen av faktiska
 * deltagare. 0 betyder att delen saknar underlag. Atmosfär räknas bara från
 * omdömen vars modell innehåller den.
 */
export function placeRatingAspects(visits: readonly Visit[]): PlaceRatingAspects {
  const rated = visits.flatMap((visit) =>
    (visit.visibleReviews ?? []).flatMap((review) => {
      const overall = effectiveReviewOverall(review, visit.isTakeaway === true);
      return visit.participantIds.includes(review.userId) && review.ratingVisible && overall != null
        ? [{ review, visit }]
        : [];
    }),
  );
  const average = (values: number[]) =>
    values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : 0;
  const aspect = (key: AspectKey) =>
    average(
      rated.flatMap(({ review, visit }) => {
        if (
          key === "atmosphere" &&
          !reviewModelIncludesAtmosphere(
            effectiveReviewModel(review.reviewModel, visit.isTakeaway === true),
          )
        ) {
          return [];
        }
        const value = review[key];
        return value != null ? [value] : [];
      }),
    );
  return {
    taste: aspect("taste"),
    value: aspect("value"),
    service: aspect("service"),
    atmosphere: aspect("atmosphere"),
  };
}

/**
 * Underlaget bakom snittet: antal deltagaromdömen med delbetyg och hur många
 * besök de kommer från, med samma urval som placeRatingAspects. Ett äldre
 * omdöme med bara helhetsbetyg räknas inte.
 */
export function placeRatingBasis(visits: readonly Visit[]): { reviews: number; visits: number } {
  let reviews = 0;
  let ratedVisits = 0;
  for (const visit of visits) {
    const count = (visit.visibleReviews ?? []).filter(
      (review) =>
        visit.participantIds.includes(review.userId) &&
        review.ratingVisible &&
        effectiveReviewOverall(review, visit.isTakeaway === true) != null &&
        (review.taste != null || review.value != null || review.service != null),
    ).length;
    reviews += count;
    if (count > 0) ratedVisits += 1;
  }
  return { reviews, visits: ratedVisits };
}

/** Detaljerna visas bara när minst en del har underlag. */
export function hasPlaceRatingAspects(aspects: PlaceRatingAspects): boolean {
  return Object.values(aspects).some((value) => value > 0);
}
