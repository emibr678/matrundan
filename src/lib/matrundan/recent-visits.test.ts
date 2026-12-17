import { expect, test } from "bun:test";
import { previewComment, recentVisits } from "./recent-visits";
import type { Visit, VisibleReview } from "./types";

const visit: Visit = {
  id: "v", placeId: "p", date: "2026-10-10", meal: "fika",
  createdBy: "a", participantIds: ["a", "b"], overall: 0,
};

const review: VisibleReview = {
  id: "r", userId: "a", overall: null, ratingVisible: false,
  commentVisible: true, comment: "Gott!",
};

test("Hem följer historikens datumordning och visar högst tre även vid återbesök", () => {
  const visits = ["01", "03", "03", "02"].map((day, i) => ({
    ...visit, date: "2026-11-" + day, id: String(i),
  }));
  expect(recentVisits(visits).map((v) => v.id)).toEqual(["1", "2", "3"]);
  expect(visits[0].id).toBe("0");
  expect(recentVisits([])).toEqual([]);
});

test("en synlig kommentar räcker, även utan betyg", () => {
  expect(previewComment({ ...visit, visibleReviews: [review] }, "a")?.text).toBe("Gott!");
  const other = { ...review, id: "s", userId: "b" };
  expect(previewComment({ ...visit, visibleReviews: [review, other] }, "a")?.id).toBe("s");
});

test("dolda kommentarer och korrigerat deltagande kan inte kringgås via gammal text", () => {
  const shared = { ...visit, linkType: "shared" as const, comment: "privat" };
  expect(previewComment(shared, "a")).toBeUndefined();
  for (const row of [{ ...review, commentVisible: false }, { ...review, userId: "c" }]) {
    expect(previewComment({ ...shared, visibleReviews: [row] }, "a")).toBeUndefined();
  }
});
