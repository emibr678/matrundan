import { describe, expect, test } from "bun:test";

import type { Visit, VisitParticipant } from "./types";
import { getVisitPeople, possessiveName, shortenComment, visitDateHeading } from "./visit-people";

const person = (id: string, status: VisitParticipant["status"] = "active"): VisitParticipant => ({
  id,
  name: id,
  avatar: null,
  avatarImage: null,
  status,
});
const review = (userId: string) => ({
  id: `review-${userId}`,
  userId,
  overall: 4,
  taste: 4,
  value: 4,
  service: 4,
  atmosphere: null,
  reviewModel: "food_v0_3d" as const,
  comment: "Gott.",
  ratingVisible: true,
  commentVisible: true,
});
const photo = (uploadedBy: string, n: number) => ({
  url: `/${uploadedBy}-${n}.jpg`,
  uploadedBy,
  mimeType: "image/jpeg",
  byteSize: 1,
  width: 1,
  height: 1,
  createdAt: `2026-12-0${n}T12:00:00.000Z`,
  updatedAt: `2026-12-0${n}T12:00:00.000Z`,
});
const visit = (overrides: Partial<Visit>): Visit => ({
  id: "v",
  placeId: "p",
  date: "2026-12-18T18:00:00.000Z",
  meal: "middag",
  participantIds: ["Alex", "Noor", "Sam"],
  overall: 4,
  taste: 4,
  value: 4,
  service: 4,
  comment: "",
  createdBy: "Alex",
  ...overrides,
});

describe("getVisitPeople", () => {
  test("sätter dig först, sedan de som lämnat omdöme, övriga och sist gäster", () => {
    const result = getVisitPeople(
      visit({ visibleReviews: [review("Sam")] }),
      [person("Aya", "guest"), person("Noor"), person("Sam"), person("Alex")],
      "Alex",
    );
    expect(result.people.map((item) => item.id)).toEqual(["Alex", "Sam", "Noor", "Aya"]);
    expect(result.people[0].own).toBe(true);
    expect(result.solo).toBe(false);
  });

  test("samlar bilderna per person i samma ordning som ansiktena", () => {
    const result = getVisitPeople(
      visit({ photos: [photo("Sam", 1), photo("Alex", 2), photo("Sam", 3)] }),
      [person("Sam"), person("Noor"), person("Alex")],
      "Alex",
    );
    expect(result.photos.map((item) => item.uploadedBy)).toEqual(["Alex", "Sam", "Sam"]);
    const byId = Object.fromEntries(result.people.map((item) => [item.id, item]));
    expect([byId.Sam.firstPhotoIndex, byId.Sam.photoCount]).toEqual([1, 2]);
    expect([byId.Noor.firstPhotoIndex, byId.Noor.photoCount]).toEqual([-1, 0]);
  });

  test("behåller bilder från någon som inte längre syns bland deltagarna", () => {
    const result = getVisitPeople(
      visit({ photos: [photo("Lina", 1), photo("Alex", 2)] }),
      [person("Alex"), person("Sam")],
      "Alex",
    );
    expect(result.photos.map((item) => item.uploadedBy)).toEqual(["Alex", "Lina"]);
  });

  test("känner igen ett besök på egen hand", () => {
    expect(getVisitPeople(visit({}), [person("Alex")], "Alex").solo).toBe(true);
    expect(
      getVisitPeople(visit({ externalParticipantCount: 2 }), [person("Alex")], "Alex").solo,
    ).toBe(false);
  });
});

test("possessiveName följer svensk genitiv", () => {
  expect(["Noor", "Andreas", "Max", "Liz"].map(possessiveName)).toEqual([
    "Noors",
    "Andreas",
    "Max",
    "Liz",
  ]);
});

test("visitDateHeading visar året bara när det inte är i år", () => {
  const now = new Date("2026-12-24T12:00:00.000Z");
  expect(visitDateHeading("2026-12-18T12:00:00.000Z", now)).toBe("Fredag 18 december");
  expect(visitDateHeading("2025-12-18T12:00:00.000Z", now)).toBe("Torsdag 18 december 2025");
});

describe("shortenComment", () => {
  test("korta kommentarer lämnas orörda, långa kortas vid ett ordslut", () => {
    expect(shortenComment("Åt mat")).toBe("Åt mat");
    const short = shortenComment("Fantastiskt gott bröd ".repeat(20).trim());
    expect(short.length).toBeLessThanOrEqual(202);
    expect(short).toMatch(/(Fantastiskt|gott|bröd) …$/);
  });
});
