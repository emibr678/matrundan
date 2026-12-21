import { expect, test } from "bun:test";
import {
  compactPersonName,
  formatRecentDate,
  previewComment,
  recentVisits,
  summarizeVisitPeople,
} from "./recent-visits";
import type { Visit, VisibleReview } from "./types";

const visit: Visit = {
  id: "v",
  placeId: "p",
  date: "2026-10-10",
  meal: "fika",
  createdBy: "a",
  participantIds: ["a", "b"],
  overall: 0,
};

const review: VisibleReview = {
  id: "r",
  userId: "a",
  overall: null,
  ratingVisible: false,
  commentVisible: true,
  comment: "Gott!",
};

test("Hem följer historikens datumordning och visar högst tre även vid återbesök", () => {
  const visits = ["01", "03", "03", "02"].map((day, i) => ({
    ...visit,
    date: "2026-11-" + day,
    id: String(i),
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
  for (const row of [
    { ...review, commentVisible: false },
    { ...review, userId: "c" },
  ]) {
    expect(previewComment({ ...shared, visibleReviews: [row] }, "a")).toBeUndefined();
  }
});

test("Hem räknar kalenderdagar även på kvällen och skriver ut veckor", () => {
  const now = new Date(2026, 11, 17, 23, 55);
  expect(formatRecentDate("2026-12-17", now)).toBe("Idag");
  expect(formatRecentDate("2026-12-16", now)).toBe("Igår");
  expect(formatRecentDate("2026-12-11", now)).toBe("För 6 dagar sedan");
  expect(formatRecentDate("2026-12-10", now)).toBe("För en vecka sedan");
  expect(formatRecentDate("2026-12-03", now)).toBe("För 2 veckor sedan");
  expect(formatRecentDate("2026-11-17", now)).toContain("2026");
});

const ppl = (...names: string[]) => names.map((name, i) => ({ id: "m" + i, name }));

test("kompakta namn: första ordet, hela namnet vid krock eller ensamt ord", () => {
  const all = ppl("Karin Blezell Bråkenhielm", "Emil B.B", "Emil Andersson", "Mamma");
  expect(compactPersonName(all[0], all)).toBe("Karin");
  expect(compactPersonName(all[1], all)).toBe("Emil B.B");
  expect(compactPersonName(all[2], all)).toBe("Emil Andersson");
  expect(compactPersonName(all[3], all)).toBe("Mamma");
  expect(compactPersonName({ id: "x", name: "  Lisa   Karlsson " }, all)).toBe("Lisa");
});

test("deltagarsammanfattning: högst två namn, +N räknar även utomstående, fullständig text för skärmläsare", () => {
  const group = ppl("Karin Blezell", "Emil B.B", "Olle Nord", "Pia Syd");
  expect(summarizeVisitPeople([], 0, group)).toMatchObject({ shown: [], more: 0 });
  const two = summarizeVisitPeople(group.slice(0, 2), 0, group);
  expect(two.shown.map((s) => s.label)).toEqual(["Karin", "Emil"]);
  expect(two.more).toBe(0);
  const many = summarizeVisitPeople(group, 2, group);
  expect(many.more).toBe(4);
  expect(many.accessible).toBe("Karin Blezell, Emil B.B, Olle Nord, Pia Syd, 2 utanför gruppen");
  expect(summarizeVisitPeople([], 1, group).more).toBe(1);
});

test("aggregerad kommentar utan omdömeslista bär bara upphov från en faktisk deltagare", () => {
  const withComment = { ...visit, comment: " Saras minne ", commentAuthorId: "b" };
  expect(previewComment(withComment, "a")).toEqual({
    text: "Saras minne",
    author: "b",
    id: undefined,
  });
  expect(previewComment({ ...withComment, commentAuthorId: "x" }, "a")?.author).toBeUndefined();
  expect(
    previewComment({ ...withComment, commentAuthorId: undefined }, "a")?.author,
  ).toBeUndefined();
});
