import type { PracticalInfoSaveResult } from "./practical-info";

/**
 * Kvittens när pennan har sparat. Den säger att det är klart, inte hur
 * uppgifterna fördelas mellan grupper.
 */
export function practicalInfoSaveMessage(
  result: PracticalInfoSaveResult,
  options: {
    /** Exempelgruppen och demo sparar bara i webbläsaren. */
    browserOnly: boolean;
  },
): { title: string; description?: string } {
  const outcomes = [result.website, result.openingHours].filter(
    (outcome) => outcome !== "unchanged",
  );
  if (outcomes.length === 0) return { title: "Inga ändringar att spara." };
  const title = outcomes.every((outcome) => outcome === "cleared")
    ? "Tack! Uppgiften är borttagen."
    : "Tack! Nu är det ändrat.";
  if (options.browserOnly) {
    return { title, description: "I det här läget sparas ändringen bara i webbläsaren." };
  }
  if (outcomes.includes("local")) {
    return { title, description: "Länken visas bara för gruppen." };
  }
  return { title };
}
