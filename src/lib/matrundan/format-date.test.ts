import { describe, expect, test } from "bun:test";

import { formatDate } from "./store";

describe("formatDate", () => {
  test("ett besöksdatum räknas i kalenderdagar oavsett klockslag", () => {
    const lateEvening = new Date(2026, 11, 21, 23, 30);
    const earlyMorning = new Date(2026, 11, 21, 0, 15);

    expect(formatDate("2026-12-21", lateEvening)).toBe("idag");
    expect(formatDate("2026-12-21", earlyMorning)).toBe("idag");
    expect(formatDate("2026-12-20", lateEvening)).toBe("igår");
    expect(formatDate("2026-12-15", lateEvening)).toBe("6 dgr sedan");
  });

  test("äldre besöksdatum visar samma kalenderdag som sparades", () => {
    expect(formatDate("2026-09-16", new Date(2026, 11, 21, 12))).toBe("16 sep. 2026");
  });
});
