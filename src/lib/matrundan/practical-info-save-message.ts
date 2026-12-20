import type { PracticalInfoSaveOutcome, PracticalInfoSaveResult } from "./practical-info";

export interface PracticalInfoSaveMessageOptions {
  /** Live-läget kan dela; exempelgruppen och demo sparar bara i webbläsaren. */
  canShare: boolean;
  /** Finns en gemensam uppgift som gruppen ser när det egna valet tas bort? */
  websiteFallback: boolean;
  openingHoursFallback: boolean;
}

function websiteSentence(outcome: PracticalInfoSaveOutcome, fallback: boolean): string | null {
  switch (outcome) {
    case "shared":
      return "Webbplatsen delas nu med andra grupper.";
    case "already_known":
      return "Webbplatsen fanns redan för stället.";
    case "local_conflict":
      return "Webbplatsen sparades för gruppen och kontrolleras innan den kan delas.";
    case "local_insufficient":
      return "Webbplatsen sparades bara för gruppen eftersom den inte kunde delas.";
    case "local":
      return "Webbplatsen sparades för gruppen.";
    case "cleared":
      return fallback
        ? "Gruppen visar nu den gemensamma webbplatsen."
        : "Gruppens webbplats är borttagen.";
    default:
      return null;
  }
}

function openingHoursSentence(outcome: PracticalInfoSaveOutcome, fallback: boolean): string | null {
  switch (outcome) {
    case "shared":
      return "Öppettiderna delas nu med andra grupper.";
    case "already_known":
      return "Öppettiderna fanns redan för stället.";
    case "local_conflict":
      return "Öppettiderna sparades för gruppen och kontrolleras innan de kan delas.";
    case "local_insufficient":
      return "Öppettiderna sparades bara för gruppen. För att dela dem behövs en länk där tiderna står.";
    case "local":
      return "Öppettiderna sparades för gruppen.";
    case "cleared":
      return fallback
        ? "Gruppen visar nu de gemensamma öppettiderna."
        : "Gruppens öppettider är borttagna.";
    default:
      return null;
  }
}

/**
 * Återkoppling per fält. Varje ändrat fält får sin egen mening så att ett
 * blandat utfall aldrig döljs, till exempel att webbplatsen delades men
 * öppettiderna bara sparades för gruppen.
 */
export function practicalInfoSaveMessage(
  result: PracticalInfoSaveResult,
  options: PracticalInfoSaveMessageOptions,
): { title: string; description?: string } {
  const sentences = [
    websiteSentence(result.website, options.websiteFallback),
    openingHoursSentence(result.openingHours, options.openingHoursFallback),
  ].filter((sentence): sentence is string => Boolean(sentence));
  if (sentences.length === 0) return { title: "Inga ändringar att spara." };
  if (!options.canShare) sentences.push("I det här läget sparas ändringen bara i webbläsaren.");
  const anyShared = result.website === "shared" || result.openingHours === "shared";
  return { title: anyShared ? "Sparat och delat" : "Sparat", description: sentences.join(" ") };
}
