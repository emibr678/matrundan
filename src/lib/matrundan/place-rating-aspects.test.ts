import { describe, expect, test } from "bun:test";

import { EXAMPLE_FIXTURE_REFERENCE_TIME, EXAMPLE_IDS, buildExampleState } from "./example-data";
import {
  hasPlaceRatingAspects,
  placeRatingAspects,
  placeOverallRating,
} from "./place-rating-aspects";
import type { Visit, VisibleReview } from "./types";

function review(overrides: Partial<VisibleReview> = {}): VisibleReview {
  return {
    id: "review-1",
    userId: "user-1",
    overall: 4,
    taste: 4,
    value: 4,
    service: 4,
    comment: null,
    ratingVisible: true,
    commentVisible: true,
    ...overrides,
  };
}

function visit(overrides: Partial<Visit> = {}): Visit {
  return {
    id: "visit-1",
    placeId: "place-1",
    date: "2026-08-10",
    meal: "middag",
    participantIds: ["user-1", "user-2"],
    currentUserParticipationStatus: "participant",
    overall: 4,
    createdBy: "user-1",
    visibleReviews: [],
    ...overrides,
  };
}

function exampleAspects(placeId: string) {
  const state = buildExampleState(new Date(EXAMPLE_FIXTURE_REFERENCE_TIME));
  return placeRatingAspects(state.visits.filter((item) => item.placeId === placeId));
}

describe("gruppens snitt per del", () => {
  test("räknar synliga deltagaromdömen över alla besök", () => {
    const aspects = placeRatingAspects([
      visit({
        id: "a",
        visibleReviews: [review({ taste: 5, value: 3, service: 4, reviewModel: "food_v0_3d" })],
      }),
      visit({
        id: "b",
        visibleReviews: [
          review({ userId: "user-2", taste: 3, value: 5, service: 2, reviewModel: "food_v0_3d" }),
        ],
      }),
    ]);

    expect(aspects).toEqual({ taste: 4, value: 4, service: 3, atmosphere: 0 });
  });

  test("utelämnar dolda betyg och omdömen från andra än deltagarna", () => {
    const aspects = placeRatingAspects([
      visit({
        participantIds: ["user-1"],
        visibleReviews: [
          review({ taste: 2, reviewModel: "food_v0_3d" }),
          review({ id: "hidden", userId: "user-1", taste: 5, ratingVisible: false }),
          review({ id: "outsider", userId: "user-9", taste: 5, reviewModel: "food_v0_3d" }),
        ],
      }),
    ]);

    expect(aspects.taste).toBe(2);
  });

  test("atmosfär räknas bara från omdömen vars modell innehåller den", () => {
    const aspects = placeRatingAspects([
      visit({
        id: "old",
        visibleReviews: [review({ reviewModel: "food_v0_3d", atmosphere: 1 })],
      }),
      visit({
        id: "new",
        visibleReviews: [
          review({ userId: "user-2", reviewModel: "food_v1_atmosphere", atmosphere: 5 }),
        ],
      }),
    ]);

    expect(aspects.atmosphere).toBe(5);
  });

  test("saknar detaljer när inget omdöme har underlag", () => {
    const aspects = placeRatingAspects([visit()]);

    expect(hasPlaceRatingAspects(aspects)).toBe(false);
  });
});

describe("gruppens snitt i exempelgruppen", () => {
  test("Kvartersbordets historiska tredimensionella omdöme ger ingen atmosfär", () => {
    const aspects = exampleAspects(EXAMPLE_IDS.places.sharedVisit);

    expect(hasPlaceRatingAspects(aspects)).toBe(true);
    expect(aspects.atmosphere).toBe(0);
  });

  test("Kardemummaköket och Rundans Bistro har underlag för atmosfär", () => {
    expect(exampleAspects(EXAMPLE_IDS.places.repeatCafe).atmosphere).toBeGreaterThan(0);
    expect(exampleAspects(EXAMPLE_IDS.places.providerBistro).atmosphere).toBeGreaterThan(0);
  });

  test("Falafelfredags hämtmat ger smak, prisvärdhet och service men ingen atmosfär", () => {
    const aspects = exampleAspects(EXAMPLE_IDS.places.limitedInfo);

    expect(aspects.taste).toBeGreaterThan(0);
    expect(aspects.value).toBeGreaterThan(0);
    expect(aspects.service).toBeGreaterThan(0);
    expect(aspects.atmosphere).toBe(0);
  });
});

describe("gruppens helhetsbetyg och underlag", () => {
  test("räknar synliga deltagaromdömen och unika besök de kommer från", () => {
    const rating = placeOverallRating([
      visit({
        id: "a",
        visibleReviews: [
          review({ overall: 5, reviewModel: "food_v0_overall" }),
          review({ id: "b", userId: "user-2", overall: 3, reviewModel: "food_v0_overall" }),
        ],
      }),
      visit({ id: "c", visibleReviews: [review({ ratingVisible: false })] }),
      visit({
        id: "d",
        visibleReviews: [review({ userId: "user-9", overall: 1, reviewModel: "food_v0_overall" })],
      }),
      visit({
        id: "glas",
        meal: "dryck",
        visibleReviews: [review({ overall: 1, reviewModel: "food_v0_overall" })],
      }),
    ]);

    expect(rating).toEqual({ overall: 4, count: 2, visits: 1 });
  });

  test("Rundans Bistro räknar med det äldre omdömet med bara helhetsbetyg", () => {
    const state = buildExampleState(new Date(EXAMPLE_FIXTURE_REFERENCE_TIME));
    const visits = state.visits.filter(
      (item) => item.placeId === EXAMPLE_IDS.places.providerBistro,
    );

    expect(placeOverallRating(visits)).toMatchObject({ count: 4, visits: 2 });
  });
});
