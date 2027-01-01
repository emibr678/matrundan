import { expect, test } from "bun:test";
import { decorForPlace } from "./place-decor";

test("samma ställe får alltid samma tallrik", () => {
  // Låsta värden: ändras de byter alla gruppers ställen utseende.
  expect(decorForPlace("p1")).toEqual({ color: 1, pattern: "rings" });
  expect(decorForPlace("00000000-0000-4000-8000-000000000001")).toEqual({
    color: 0,
    pattern: "dots",
  });
});

test("alla 36 tallrikar förekommer och fördelas jämnt", () => {
  const counts = new Map<string, number>();
  for (let index = 0; index < 3600; index += 1) {
    const { color, pattern } = decorForPlace(`place-${index}`);
    const key = `${color}-${pattern}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  expect(counts.size).toBe(36);
  expect(Math.min(...counts.values())).toBeGreaterThan(50);
  expect(Math.max(...counts.values())).toBeLessThan(200);
});
