import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { AppState, Visit, VisibleReview } from "./types";
import { saveOwnDemoReviewForVisit } from "./demo-visit-participation";
import { getVisitReviewSummary } from "./visit-reviews";
import { isVisitReviewPending } from "./pending-visit-reviews";
import { hasCompleteVisitRating } from "./review-model";

const memory: VisibleReview = {
  id: "same",
  userId: "me",
  overall: null,
  comment: "Minnet",
  commentVisible: false,
  ratingVisible: false,
};
const visit: Visit = {
  id: "v",
  placeId: "p",
  createdBy: "me",
  date: "2026-12-13",
  meal: "lunch",
  participantIds: ["me", "other"],
  overall: 0,
  visibleReviews: [memory],
};
describe("Frivilliga betyg (#508)", () => {
  test("kommentaren visas bara där den är delad och räknas aldrig som betyg", () => {
    expect(isVisitReviewPending(visit, "me")).toBe(true);
    expect(isVisitReviewPending(visit, "outsider")).toBe(false);
    expect(isVisitReviewPending({ ...visit, meal: "dryck" }, "me")).toBe(false);
    expect(getVisitReviewSummary(visit, "other").reviews).toHaveLength(0);
    const shared = getVisitReviewSummary(
      { ...visit, visibleReviews: [{ ...memory, commentVisible: true }] },
      "other",
    );
    expect(shared.reviews).toHaveLength(1);
    expect(shared.reviewCount).toBe(0);
  });
  test("historiska helhetsbetyg är klara, partiella detaljbetyg är inte klara", () => {
    expect(hasCompleteVisitRating({ ...memory, overall: 4, reviewModel: "food_v0_overall" })).toBe(
      true,
    );
    expect(
      hasCompleteVisitRating({
        ...memory,
        overall: 4,
        reviewModel: "food_v1_atmosphere",
        taste: 4,
        service: 4,
        value: 4,
      }),
    ).toBe(false);
  });
  for (const takeaway of [false, true])
    test("kompletterar samma rad och bevarar privat kommentar, hämtmat " + takeaway, () => {
      const state = {
        currentUserId: "me",
        visits: [{ ...visit, isTakeaway: takeaway }],
        places: [{ id: "p", occasions: [] }],
      } as unknown as AppState;
      const input = {
        taste: 3,
        value: 4,
        service: 5,
        comment: null,
        atmosphere: takeaway ? null : 4,
      };
      if (!takeaway) expect(() => saveOwnDemoReviewForVisit(state, "v", input)).toThrow();
      expect(() =>
        saveOwnDemoReviewForVisit(state, "v", {
          ...input,
          service: null,
          reviewOccasions: ["middag"],
        }),
      ).toThrow();
      const result = saveOwnDemoReviewForVisit(state, "v", {
        ...input,
        reviewOccasions: takeaway ? [] : ["middag"],
      }).visits[0];
      expect(result.visibleReviews).toHaveLength(1);
      expect(result.visibleReviews?.[0]).toMatchObject({
        id: "same",
        overall: 4,
        comment: "Minnet",
        commentVisible: false,
        ratingVisible: true,
      });
      expect(isVisitReviewPending(result, "me")).toBe(false);
      expect(getVisitReviewSummary(result, "me").reviewCount).toBe(1);
    });
  test("SQL skiljer första betyget från kommentar och behåller gruppval", () => {
    const migration = readFileSync(
      "supabase/migrations/20261213211500_optional_visit_ratings.sql",
      "utf8",
    );
    expect(migration).toContain("IF _normalized_comment IS NOT NULL OR _has_review THEN");
    expect(migration).toContain("IF _existing_overall IS NULL AND NOT _scoreless THEN");
    expect(migration).toContain("COALESCE(reviews.comment, EXCLUDED.comment)");
    expect(migration).toContain("comment_visible = review_group_visibility.comment_visible");
    expect(migration.match(/own_review.overall IS NULL/g)).toHaveLength(2);
    expect(migration).toContain("AND own_review.overall IS NOT NULL");
    expect(migration).toContain("AND review.overall IS NOT NULL, true");
    expect(migration).toContain("FROM PUBLIC, anon, authenticated, service_role");
  });
});
