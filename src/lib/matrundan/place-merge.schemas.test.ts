import { expect, test } from "bun:test";
import {
  placeMergeActionSchema as action,
  placeMergeRequestSchema as request,
  placeMergeResultSchema as result,
} from "./place-merge.schemas";

const id = (n: number) => "15800000-0000-4000-8000-00000000000" + n;
const pair = { groupId: id(1), manualPlaceId: id(2), externalPlaceId: id(3) };
const review = { groupId: id(1), reviewId: id(4), version: id(5) };
const manual = {
  placeId: id(2),
  name: "Test",
  address: "Testgatan 1",
  city: "Teststad",
  lat: 59,
  lng: 18,
};
const ready = {
  status: "ready",
  manual,
  external: { ...manual, placeId: id(3) },
  action: "confirm",
  conflicts: ["notes"],
  choices: { notes: { manual: "A", external: "B" } },
  reviewId: id(4),
  version: id(5),
};

test("a request names two distinct places and supplies no trust claims", () => {
  expect(request.parse(pair)).toEqual(pair);
  expect(request.safeParse({ ...pair, externalPlaceId: id(2) }).success).toBe(false);
  for (const key of ["actorId", "role", "provider", "verified", "sourceGroupId"])
    expect(request.safeParse({ ...pair, [key]: id(6) }).success).toBe(false);
});

test("suggestions cannot resolve conflicts or retarget reviews", () => {
  const suggestion = { ...review, action: "suggest" };
  expect(action.safeParse(suggestion).success).toBe(true);
  for (const extra of [{ decisions: {} }, { manualPlaceId: id(6) }, { version: undefined }])
    expect(action.safeParse({ ...suggestion, ...extra }).success).toBe(false);
});

test("decisions reference existing choices or a bounded combined note", () => {
  const confirm = { ...review, action: "confirm" };
  for (const notes of ["both", { combined: "Gemensam anteckning" }])
    expect(action.safeParse({ ...confirm, decisions: { notes, symbol: "manual" } }).success).toBe(
      true,
    );
  for (const decisions of [
    { notes: { combined: " " } },
    { notes: { combined: "a".repeat(2001) } },
    { symbol: "other" },
    { otherGroup: id(8) },
    { notes: { combined: "ok", actor: id(7) } },
  ])
    expect(action.safeParse({ ...confirm, decisions }).success).toBe(false);
});

test("pending and rejected outcomes never carry private state", () => {
  for (const status of ["review_required", "identity_conflict", "stale"]) {
    expect(result.safeParse({ status }).success).toBe(true);
    for (const key of ["count", "reason", "groupId", "reviewId", "placeId", "actor", "details"])
      expect(result.safeParse({ status, [key]: id(4) }).success).toBe(false);
  }
});

test("ready is scoped to the permitted action with minimal identity fields", () => {
  expect(result.safeParse(ready).success).toBe(true);
  for (const extra of [
    { external: manual },
    { manual: { ...manual, notes: "secret" } },
    { action: "suggest" },
    { conflicts: ["symbol", "symbol"] },
    { conflicts: ["groupCount"] },
  ])
    expect(result.safeParse({ ...ready, ...extra }).success).toBe(false);
});

test("success and retry only return the surviving identity", () => {
  for (const status of ["merged", "already_merged"]) {
    expect(result.safeParse({ status, placeId: id(3) }).success).toBe(true);
    expect(result.safeParse({ status }).success).toBe(false);
    expect(result.safeParse({ status, placeId: id(3), operation: id(4) }).success).toBe(false);
  }
});

test("review choices exactly match authorized differences", () => {
  for (const choices of [
    {},
    { notes: { manual: "A", external: "B", actor: id(7) } },
    { symbol: { manual: "A", external: "B" } },
  ]) {
    expect(result.safeParse({ ...ready, choices }).success).toBe(false);
  }
  expect(
    result.safeParse({ ...ready, action: "suggest", choices: {}, conflicts: [] }).success,
  ).toBe(true);
  expect(result.safeParse({ ...ready, action: "suggest", conflicts: [] }).success).toBe(false);
});
