import {
  effectiveReviewModel,
  effectiveReviewOverall,
  reviewModelIncludesAtmosphere,
} from "./review-model";
import type { Visit } from "./types";
import { visitHasScore } from "./visit-context";

export interface PlaceRatingAspects {
  taste: number;
  value: number;
  service: number;
  atmosphere: number;
}

type AspectKey = keyof PlaceRatingAspects;

/**
 * Det gemensamma urvalet bakom ställets betyg: synliga omdömen med
 * helhetsbetyg från faktiska deltagare, på besök som ger poäng (inte Ett glas).
 * Helhetsbetyget, underlaget och delbetygen bygger alla på detta urval, så att
 * de inte kan glida isär när ett besök byter typ. Historiska omdömen ligger
 * kvar på besöket och räknas igen om det blir ett matbesök.
 */
function placeRatedReviews(visits: readonly Visit[]) {
  return visits.filter(visitHasScore).flatMap((visit) =>
    (visit.visibleReviews ?? []).flatMap((review) => {
      if (!visit.participantIds.includes(review.userId) || !review.ratingVisible) return [];
      const overall = effectiveReviewOverall(review, visit.isTakeaway === true);
      return overall != null ? [{ review, visit, overall }] : [];
    }),
  );
}

/**
 * Gruppens betyg per del för ett ställe, ur samma urval som helhetsbetyget.
 * 0 betyder att delen saknar underlag. Atmosfär räknas bara från omdömen vars
 * modell innehåller den.
 */
export function placeRatingAspects(visits: readonly Visit[]): PlaceRatingAspects {
  const rated = placeRatedReviews(visits);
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

/** Helhetsbetygen bakom ställets betyg, med det besök varje omdöme hör till. */
export function placeOverallRatings(
  visits: readonly Visit[],
): { visitId: string; overall: number }[] {
  return placeRatedReviews(visits).map(({ visit, overall }) => ({ visitId: visit.id, overall }));
}

/** Gruppens helhetsbetyg, antal omdömen och hur många besök de kommer från. */
export function placeOverallRating(visits: readonly Visit[]): {
  overall: number;
  count: number;
  visits: number;
} {
  const ratings = placeOverallRatings(visits);
  if (!ratings.length) return { overall: 0, count: 0, visits: 0 };
  const sum = ratings.reduce((total, rating) => total + rating.overall, 0);
  return {
    overall: sum / ratings.length,
    count: ratings.length,
    visits: new Set(ratings.map((rating) => rating.visitId)).size,
  };
}

/** Detaljerna visas bara när minst en del har underlag. */
export function hasPlaceRatingAspects(aspects: PlaceRatingAspects): boolean {
  return Object.values(aspects).some((value) => value > 0);
}
