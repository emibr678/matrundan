import { describe, expect, test } from "bun:test";

import {
  buildOpeningHoursScheduleFromInputs,
  OPENING_HOURS_DAY_CODES,
  openingHoursDayInput,
  openingHoursDaySummary,
  openingHoursForDate,
  openingHoursWeekSummary,
  parseOpeningHours,
  type OpeningHoursDayCode,
} from "./opening-hours";

function inputs(overrides: Partial<Record<OpeningHoursDayCode, string>>) {
  return OPENING_HOURS_DAY_CODES.reduce<Record<OpeningHoursDayCode, string>>(
    (result, code) => {
      result[code] = overrides[code] ?? "";
      return result;
    },
    {} as Record<OpeningHoursDayCode, string>,
  );
}

describe("öppettider från OSM", () => {
  test("normaliserar vanliga veckointervall och stängda dagar", () => {
    const schedule = parseOpeningHours("Mo-Fr 11:00-22:00; Sa 12:00-23:30; Su off");
    expect(schedule).not.toBeNull();
    expect(schedule?.days[0].intervals).toEqual(["11–22"]);
    expect(schedule?.days[5].intervals).toEqual(["12–23:30"]);
    expect(schedule?.days[6].closed).toBe(true);
    expect(schedule?.partiallyParsed).toBe(false);
  });

  test("bevarar flera intervall och tider efter midnatt utan att gissa öppet nu", () => {
    const schedule = parseOpeningHours("Mo-Fr 11:00-14:00,17:00-22:00; Sa-Su 17:00-02:00");
    expect(schedule?.days[0].intervals).toEqual(["11–14", "17–22"]);
    expect(schedule?.days[5].intervals).toEqual(["17–2"]);
  });

  test("hanterar dygnet runt", () => {
    const schedule = parseOpeningHours("24/7");
    expect(schedule?.days.every((day) => day.intervals[0] === "Dygnet runt")).toBe(true);
  });

  test("markerar specialregler utan att lämna dem vidare som rådata", () => {
    const schedule = parseOpeningHours("Mo-Fr 11:00-22:00; PH off");
    expect(schedule?.partiallyParsed).toBe(true);
    expect(schedule).not.toHaveProperty("raw");
    expect(schedule).not.toHaveProperty("specialRules");
  });

  test("ger dagens sammanfattning utan realtidsstatus", () => {
    const schedule = parseOpeningHours("Mo 11:00-22:00; Tu off");
    expect(schedule).not.toBeNull();
    const monday = openingHoursForDate(schedule!, new Date("2026-08-03T12:00:00+02:00"));
    const tuesday = openingHoursForDate(schedule!, new Date("2026-08-04T12:00:00+02:00"));
    expect(openingHoursDaySummary(monday)).toBe("11–22");
    expect(openingHoursDaySummary(tuesday)).toBe("Stängt");
  });

  test("använder matställets tidszon när datumet skiljer sig från enheten", () => {
    const schedule = parseOpeningHours("Mo 11:00-22:00; Su off");
    expect(schedule).not.toBeNull();
    const instant = new Date("2026-08-03T00:30:00+02:00");
    const stockholm = openingHoursForDate(schedule!, instant, "Europe/Stockholm");
    const newYork = openingHoursForDate(schedule!, instant, "America/New_York");
    expect(openingHoursDaySummary(stockholm)).toBe("11–22");
    expect(openingHoursDaySummary(newYork)).toBe("Stängt");
  });
});

describe("gruppens öppettider", () => {
  test("normaliserar enkel medlemstext, flera intervall och stängda dagar", () => {
    const schedule = buildOpeningHoursScheduleFromInputs(
      inputs({ Mo: "11-22", Tu: "11:30–14, 17–22", Su: "Stängt" }),
    );
    expect(schedule?.days[0].intervals).toEqual(["11–22"]);
    expect(schedule?.days[1].intervals).toEqual(["11:30–14", "17–22"]);
    expect(schedule?.days[6].closed).toBe(true);
    expect(openingHoursDayInput(schedule!.days[1])).toBe("11:30–14, 17–22");
  });

  test("tomma fält innebär att gruppen använder kartdatan", () => {
    expect(buildOpeningHoursScheduleFromInputs(inputs({}))).toBeNull();
  });

  test("avvisar otydliga tidsformat", () => {
    expect(() => buildOpeningHoursScheduleFromInputs(inputs({ Mo: "lunch till sent" }))).toThrow(
      /Måndag har ett ogiltigt tidsformat/,
    );
  });
});

describe("veckan på en rad", () => {
  test("lika dagar slås ihop och skrivs inte ut sju gånger", () => {
    expect(openingHoursWeekSummary(parseOpeningHours("Mo-Su 11:00-23:00")!)).toBe(
      "Alla dagar 11–23",
    );
    const mixed = openingHoursWeekSummary(
      parseOpeningHours("Mo-Fr 11:00-22:00; Sa 12:00-23:00; Su off")!,
    );
    expect(mixed.replaceAll("\u00a0", " ")).toBe("Mån–fre 11–22, lör 12–23, sön stängt");
  });

  test("dagar utan uppgift hoppas över", () => {
    const schedule = buildOpeningHoursScheduleFromInputs(inputs({ Mo: "11–22" }))!;
    expect(openingHoursWeekSummary(schedule).replaceAll("\u00a0", " ")).toBe("Mån 11–22");
  });
});
