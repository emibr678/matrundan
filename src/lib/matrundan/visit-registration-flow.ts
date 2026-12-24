import type { Visit, VisitMeal } from "./types";
import { VISIT_MEAL_LABEL, visitMealHasScore } from "./visit-context";

/**
 * Stegen i Registrera besök (Issue #577).
 *
 * Steg 1 är det som hände och steg 2 hur det var. Förklaringen för första
 * omdömet och klassificeringen är mellansteg som inte räknas i förloppet och
 * aldrig visas samtidigt (#363). Kvittot visas efter sparat besök.
 */
export type VisitRegistrationStep = "visit" | "guide" | "type" | "review" | "receipt";

export type VisitDateChoice = "today" | "yesterday" | "other";

/** Läget för förklaringen inför första omdömet. */
export type ReviewGuideState = "ready" | "loading" | "guide";

/** Typ av upplevelse krävs bara för besök på plats som kan betygsättas. */
export function visitNeedsOccasionClassification({
  meal,
  isTakeaway,
  placeOccasionCount,
}: {
  meal: VisitMeal | string;
  isTakeaway: boolean;
  placeOccasionCount: number;
}): boolean {
  return visitMealHasScore(meal) && !isTakeaway && placeOccasionCount === 0;
}

/**
 * Nästa steg när steg 1 är klart. Förklaringen kommer före klassificeringen.
 * Medan läget för förklaringen laddas visas förklaringssteget, som väntar,
 * så att stjärnorna aldrig visas innan det är avgjort.
 */
export function stepAfterVisit({
  scored,
  guideState,
  needsClassification,
}: {
  scored: boolean;
  guideState: ReviewGuideState;
  needsClassification: boolean;
}): VisitRegistrationStep {
  if (scored && guideState !== "ready") return "guide";
  if (needsClassification) return "type";
  return "review";
}

export function stepAfterGuide({
  needsClassification,
}: {
  needsClassification: boolean;
}): VisitRegistrationStep {
  return needsClassification ? "type" : "review";
}

export interface VisitRegistrationHeader {
  title: string;
  subtitle: string;
  progress: { current: number; total: number } | null;
}

export function visitRegistrationHeader(
  step: VisitRegistrationStep,
  scored: boolean,
): VisitRegistrationHeader {
  switch (step) {
    case "visit":
      return {
        title: "Registrera besök",
        subtitle: scored
          ? "Steg 1 av 2 · Nästa: betyg och kommentar"
          : "Steg 1 av 2 · Nästa: kommentar och bilder",
        progress: { current: 1, total: 2 },
      };
    case "guide":
      return {
        title: "Innan du sätter betyg",
        subtitle: "Visas bara första gången",
        progress: { current: 1, total: 2 },
      };
    case "type":
      return {
        title: "Innan du sätter betyg",
        subtitle: "Typ av upplevelse",
        progress: { current: 1, total: 2 },
      };
    case "review":
      return { title: "Hur var det?", subtitle: "Steg 2 av 2", progress: { current: 2, total: 2 } };
    case "receipt":
      return { title: "Registrera besök", subtitle: "Klart", progress: null };
  }
}

/** "Anna", "Anna och Bo", "Anna, Bo och Cia". */
export function joinSwedishList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} och ${items[items.length - 1]}`;
}

/**
 * Raden i kvittot om vilka som kan lägga till sina egna betyg. Bara medlemmar
 * som deltog räknas, inte gäster och inte den som registrerar.
 */
export function othersCanAddLine(otherMemberNames: string[], scored: boolean): string | null {
  if (otherMemberNames.length === 0) return null;
  return `${joinSwedishList(otherMemberNames)} kan lägga till sina egna ${
    scored ? "betyg" : "kommentarer"
  }.`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Lokalt datum som YYYY-MM-DD, valfritt förskjutet ett antal dagar. */
export function localIsoDate(offsetDays = 0, now: Date = new Date()): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

export function visitDateChoice(date: string, now: Date = new Date()): VisitDateChoice {
  if (date === localIsoDate(0, now)) return "today";
  if (date === localIsoDate(-1, now)) return "yesterday";
  return "other";
}

export function visitDateLabel(date: string, now: Date = new Date()): string {
  const choice = visitDateChoice(date, now);
  if (choice === "today") return "I dag";
  if (choice === "yesterday") return "I går";
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  const value = new Date(year, month - 1, day);
  return value.toLocaleDateString("sv-SE", {
    day: "numeric",
    month: "short",
    ...(year === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** "I dag · Middag" eller "I går · Middag · hämtmat". */
export function visitWhenLabel({
  date,
  meal,
  isTakeaway,
  now,
}: {
  date: string;
  meal: VisitMeal;
  isTakeaway: boolean;
  now?: Date;
}): string {
  const parts = [visitDateLabel(date, now), VISIT_MEAL_LABEL[meal]];
  if (isTakeaway && visitMealHasScore(meal)) parts.push("hämtmat");
  return parts.join(" · ");
}

/** Raden i besökskortet för ett sparat besök: "I går · Middag · 3 med". */
export function savedVisitSummary(visit: Visit, now?: Date): string {
  const count =
    (visit.participants?.length || visit.participantIds.length) +
    (visit.externalParticipantCount ?? 0);
  return `${visitWhenLabel({
    date: visit.date.slice(0, 10),
    meal: visit.meal,
    isTakeaway: visit.isTakeaway === true,
    now,
  })} · ${count} med`;
}

export const SCORELESS_VISIT_NOTE = "Ett glas sparas utan betyg och påverkar inte ställets betyg.";

/** Texten under stjärnorna i steg 2. */
export function ratingProgressText(filled: number, total: number): string {
  if (filled <= 0) return "Helheten räknas ut från dina betyg.";
  if (filled < total) return `${total - filled} kvar, sedan räknas helheten ut.`;
  return "Helheten är snittet av dina betyg.";
}

export function commentPlaceholder(scored: boolean): string {
  return `${scored ? "Vad åt du?" : "Vad drack du?"} Något som stack ut eller som du vill minnas …`;
}
