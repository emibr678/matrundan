import { describe, expect, test } from "bun:test";

import { parseOpeningHours } from "./opening-hours";
import { groupedOpeningHoursDeviations, openingHoursDeviations } from "./opening-hours-diff";

describe("openingHoursDeviations", () => {
  test("visar bara de dagar som skiljer sig", () => {
    const left = parseOpeningHours("Mo-Su 11:00-22:00")!;
    const right = parseOpeningHours("Mo-Fr 11:00-22:00; Sa,Su 12:00-16:00")!;
    const deviations = openingHoursDeviations(left, right);
    expect(deviations.map((day) => day.code)).toEqual(["Sa", "Su"]);
  });

  test("lika scheman ger inga avvikelser", () => {
    const schedule = parseOpeningHours("Mo-Su 11:00-22:00")!;
    expect(openingHoursDeviations(schedule, schedule)).toEqual([]);
  });

  test("följande dagar med samma skillnad slås ihop", () => {
    const left = parseOpeningHours("Mo-Su 12:00-23:00")!;
    const right = parseOpeningHours("Mo-Su 11:00-22:00")!;
    const runs = groupedOpeningHoursDeviations(left, right);
    expect(runs).toHaveLength(1);
    expect(runs[0].label).toBe(`${left.days[0].label}–${left.days[6].label}`);
  });
});
