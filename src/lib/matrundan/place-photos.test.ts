import { describe, expect, test } from "bun:test";

import { buildExampleState, EXAMPLE_IDS } from "./example-scenarios";
import { getPlacePhotos } from "./place-photos";
import { visitDisplayParticipants } from "./visit-display";

const now = new Date("2026-12-25T12:00:00Z");
const state = buildExampleState(now);
const memberById = (id: string) => state.members.find((member) => member.id === id);

function photosOf(placeId: string, visits = state.visits) {
  return getPlacePhotos(
    visits.filter((visit) => visit.placeId === placeId),
    (visit) => visitDisplayParticipants(visit, memberById),
    state.currentUserId,
    now,
  );
}

describe("getPlacePhotos", () => {
  test("visar besökets bilder i samma ordning som på besökets sida, med datum", () => {
    const photos = photosOf(EXAMPLE_IDS.places.guestReviews);
    expect(photos.map((item) => item.photo.uploadedBy)).toEqual([
      EXAMPLE_IDS.members.sam,
      EXAMPLE_IDS.members.sam,
      EXAMPLE_IDS.members.kim,
    ]);
    expect(photos[0].caption).toBe("För 2 veckor sedan");
  });

  test("tar senaste besöket först oavsett ordningen in", () => {
    const [visit] = state.visits.filter((item) => item.photos?.length === 3);
    const older = { ...visit, id: "older", date: "2026-01-01T12:00:00Z" };
    const photos = photosOf(visit.placeId, [older, visit]);
    expect(photos.map((item) => item.visit.id)).toEqual([
      ...Array(3).fill(visit.id),
      ...Array(3).fill("older"),
    ]);
  });

  test("är tom för ett ställe utan bilder", () => {
    expect(photosOf(EXAMPLE_IDS.places.formerMemberHistory)).toEqual([]);
  });
});
