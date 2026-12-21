import { openingHoursDaySummary, type OpeningHoursSchedule } from "./opening-hours";

export interface OpeningHoursDeviation {
  code: string;
  label: string;
  left: string;
  right: string;
}

/**
 * Dagar där två veckoscheman skiljer sig, i veckoordning. Används för att visa
 * skillnaden först i stället för två långa scheman sida vid sida.
 */
export function openingHoursDeviations(
  left: OpeningHoursSchedule,
  right: OpeningHoursSchedule,
): OpeningHoursDeviation[] {
  return left.days
    .map((day) => {
      const other = right.days.find((candidate) => candidate.code === day.code);
      return {
        code: day.code,
        label: day.label,
        left: openingHoursDaySummary(day),
        right: other ? openingHoursDaySummary(other) : "Ingen uppgift",
      };
    })
    .filter((day) => day.left !== day.right);
}

export interface OpeningHoursDeviationRun {
  key: string;
  /** "Måndag" eller "Måndag–Söndag" för följande dagar med samma skillnad. */
  label: string;
  left: string;
  right: string;
}

/** Följande dagar med exakt samma skillnad slås ihop till ett intervall. */
export function groupedOpeningHoursDeviations(
  left: OpeningHoursSchedule,
  right: OpeningHoursSchedule,
): OpeningHoursDeviationRun[] {
  const order: string[] = left.days.map((day) => day.code);
  const runs: (OpeningHoursDeviationRun & { first: string; last: string; lastIndex: number })[] =
    [];
  for (const day of openingHoursDeviations(left, right)) {
    const index = order.indexOf(day.code);
    const previous = runs[runs.length - 1];
    if (
      previous &&
      previous.lastIndex === index - 1 &&
      previous.left === day.left &&
      previous.right === day.right
    ) {
      previous.last = day.label;
      previous.lastIndex = index;
      continue;
    }
    runs.push({ ...day, key: day.code, first: day.label, last: day.label, lastIndex: index });
  }
  return runs.map(({ key, first, last, left: l, right: r }) => ({
    key,
    label: first === last ? first : `${first}–${last}`,
    left: l,
    right: r,
  }));
}
