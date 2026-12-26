import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../..");
const visitDialogFlow = readFileSync(
  resolve(root, "src/components/matrundan/VisitDialog.tsx"),
  "utf8",
);
const visitDialogCore = readFileSync(
  resolve(root, "src/components/matrundan/VisitDialogCore.tsx"),
  "utf8",
);
const visitRegistrationSteps = readFileSync(
  resolve(root, "src/components/matrundan/VisitRegistrationSteps.tsx"),
  "utf8",
);
const visitRegistrationDraft = readFileSync(
  resolve(root, "src/components/matrundan/useVisitRegistrationDraft.ts"),
  "utf8",
);
const firstReviewGuidance = readFileSync(
  resolve(root, "src/components/matrundan/FirstReviewGuidance.tsx"),
  "utf8",
);
const reviewContextGate = readFileSync(
  resolve(root, "src/components/matrundan/useReviewContextGate.ts"),
  "utf8",
);
const occasionPicker = readFileSync(
  resolve(root, "src/components/matrundan/OccasionPicker.tsx"),
  "utf8",
);
const addReviewDialog = readFileSync(
  resolve(root, "src/components/matrundan/AddVisitReviewDialog.tsx"),
  "utf8",
);
const flowCards = readFileSync(
  resolve(root, "src/components/matrundan/VisitFlowCards.tsx"),
  "utf8",
);
const editDialog = readFileSync(
  resolve(root, "src/components/matrundan/EditReviewDialog.tsx"),
  "utf8",
);
const editVisitDialog = readFileSync(
  resolve(root, "src/components/matrundan/EditVisitDialog.tsx"),
  "utf8",
);
const occasionClassificationStep = readFileSync(
  resolve(root, "src/components/matrundan/OccasionClassificationStep.tsx"),
  "utf8",
);
const occasionClassificationHook = readFileSync(
  resolve(root, "src/components/matrundan/useOccasionClassification.ts"),
  "utf8",
);
const ratingInput = readFileSync(resolve(root, "src/components/matrundan/Rating.tsx"), "utf8");

function normalizedSourceText(source: string): string {
  return source.replace(/\s+/g, " ");
}

describe("Issue #307 — reviewmodellens UX-kontrakt", () => {
  test("Registrera besök har klassificeringen som hårt stopp i ett eget mellansteg (#577)", () => {
    expect(visitDialogFlow).toContain('from "./VisitDialogCore"');
    expect(visitDialogCore).toContain("<FlowLayer");
    expect(visitDialogCore).toContain("Spara och fortsätt");
    expect(visitRegistrationSteps).toContain("<OccasionClassificationStep");
    expect(visitRegistrationSteps).toContain("showEyebrow={false}");
    expect(visitRegistrationDraft).toContain("useOccasionClassification");
    expect(visitRegistrationDraft).toContain("visitNeedsOccasionClassification");
    expect(visitRegistrationDraft).toContain("classification.saved ?? place?.occasions");
    // Typen sparas i steget och skickas inte med besöket.
    expect(visitRegistrationDraft).toContain("reviewOccasions: undefined");
    expect(visitDialogCore).not.toContain("<OccasionClassificationChoices");
    expect(visitDialogCore).not.toContain("Valet sparas för gruppen när du lämnar betyg.");
    expect(occasionPicker).toContain("OCCASION_LABEL[occasion]");
    expect(occasionPicker).toContain("whitespace-nowrap");
    expect(occasionPicker).toContain("grid grid-cols-3");
    expect(occasionPicker).toContain("Så fungerar det");
  });

  test("komplettering av äldre omdöme löser saknad Typ av upplevelse före betyget", () => {
    // Issue #577: ett gemensamt steg som sparar typen direkt och bara om den saknas.
    for (const expected of [
      "saveClassificationAndContinue",
      "useOccasionClassification",
      "<OccasionClassificationStep",
      "Spara och fortsätt",
      "!isTakeaway && placeOccasions.length === 0",
      "classification.notice",
    ]) {
      expect(addReviewDialog).toContain(expected);
    }
    expect(addReviewDialog).not.toContain("updatePlaceMetadata");
    expect(addReviewDialog).not.toContain("Hur skulle ni beskriva matupplevelsen?");
    expect(occasionClassificationHook).toContain("setPlaceOccasionsIfMissing");
    expect(occasionClassificationStep).toContain("occasionClassificationHeading(placeName)");
    expect(occasionClassificationStep).toContain("occasionClassificationIntro(groupName)");
    expect(occasionClassificationStep).toContain("OCCASION_DESCRIPTION[occasion]");
    expect(occasionClassificationStep).toContain("atLimit && !active");
    expect(occasionClassificationStep).toContain("Så fungerar det");
    expect(addReviewDialog).not.toContain("Valfritt – välj vad stället passar för");
  });

  test("första omdömesguiden är ett separat steg före klassificering och stjärnor", () => {
    const copy = normalizedSourceText(firstReviewGuidance);

    expect(copy).toContain("Kul att du ska lämna ditt första omdöme!");
    expect(firstReviewGuidance).toContain("{OCCASION_CONTRAST_EXAMPLE}");
    expect(copy).toContain("Tre typer av matupplevelser");
    expect(copy).toContain("Ett matställe kan beskrivas med en eller två av dem.");
    expect(firstReviewGuidance).toContain("showConclusion={false}");
    expect(addReviewDialog).toContain("Jag förstår");
    expect(visitDialogCore).toContain("Jag förstår");
    expect(reviewContextGate).toContain("USER_GUIDANCE.reviewContext");
    expect(reviewContextGate).toContain('ReviewContextGateState = "ready" | "loading" | "guide"');
    expect(addReviewDialog).toContain("useReviewContextGate");
    expect(visitRegistrationDraft).toContain("useReviewContextGate");
    expect(firstReviewGuidance).toContain("export function FirstReviewIntro");
    expect(flowCards).toContain("<FirstReviewIntro />");
    for (const flow of [addReviewDialog, visitRegistrationSteps]) {
      expect(flow).toContain("<ReviewGuideStep");
    }
  });

  test("helhetsbetyget presenteras som härlett i stället för separat input", () => {
    expect(flowCards).toContain("deriveReviewOverall");
    expect(flowCards).toContain("Helheten räknas ut när alla betyg är satta");
    expect(flowCards).toContain('atmosphere: "Atmosfär"');
  });

  test("betygskortet förklarar modellen likadant var omdömet än skrivs", () => {
    // Issue #577: hjälpknappen vid "Betygsätt som" ersätter Varför-raderna.
    expect(flowCards).toContain("Betygsätt som");
    expect(flowCards).toContain("Betygsätts på smak, service och");
    expect(flowCards).toContain("OCCASION_DESCRIPTION[occasion]");
    expect(normalizedSourceText(flowCards)).toContain("Atmosfär räknas inte med");
    for (const flow of [addReviewDialog, visitRegistrationSteps, editDialog]) {
      expect(flow).toContain("<ReviewRatingCard");
      expect(flow).toContain("<ReviewCommentCard");
      expect(flow).toContain("<VisitSummaryCard");
    }
  });

  test("omdömets och besökets flöden använder samma skal och kort", () => {
    for (const flow of [visitDialogCore, addReviewDialog, editDialog, editVisitDialog]) {
      expect(flow).toContain("<FlowLayer");
      expect(flow).not.toContain("<DialogContent");
    }
    for (const flow of [visitRegistrationSteps, editVisitDialog]) {
      expect(flow).toContain("<VisitWhenCard");
      expect(flow).toContain("<VisitWhoCard");
    }
  });

  test("Typ av upplevelse-hjälpen förklarar olika matupplevelser", () => {
    const copy = normalizedSourceText(occasionPicker);

    expect(copy).toContain("Typ av upplevelse beskriver vilken sorts matupplevelse");
    expect(copy).toContain("gruppen förknippar med ett ställe");
    expect(copy).toContain("Olika grupper kan välja olika typer för samma ställe");
    expect(occasionPicker).toContain("{OCCASION_CONTRAST_EXAMPLE}");
    expect(occasionPicker).toContain("{OCCASION_GUIDE_INTRO}");
    expect(copy.match(/Olika grupper kan välja olika typer för samma ställe/g)).toHaveLength(1);
    expect(occasionPicker).toContain("OCCASION_DESCRIPTION");
    expect(occasionPicker).toContain("Typ av upplevelse");
    expect(occasionPicker).toContain("Så fungerar det");
    expect(occasionPicker).toContain("showInstructions");
    expect(occasionPicker).toContain("OccasionClassificationChoices");
    expect(occasionPicker).toContain("<OccasionGuide />");
    expect(occasionPicker).toContain("min-h-14");
  });

  test("3D-reviews använder ordinarie härlett flöde och explicit modelluppgradering", () => {
    expect(editDialog).toContain("canUpgradeReviewModelWithAtmosphere");
    expect(editDialog).toContain("upgradeOwnReviewModel");
    expect(editDialog).toContain("modelUpgrade={");
    expect(flowCards).toContain("Ingick inte i betyget när omdömet skapades.");
    expect(flowCards).toContain("Lägg till Atmosfär");
    expect(flowCards).toContain(
      "När du sparar läggs Atmosfär till i omdömet och helhetsbetyget räknas om.",
    );
    expect(flowCards).toContain("Ångra");
    expect(editDialog).toContain("Lägga till Atmosfär?");
    expect(editDialog).toContain("Lägg till och spara");
    expect(editDialog).toContain("inte ta bort Atmosfär igen");
  });

  test("omdöme och besöksbild redigeras separat från den gemensamma besökshändelsen", () => {
    expect(editVisitDialog).not.toContain("<ReviewCommentCard");
    expect(editVisitDialog).not.toContain("<VisitPhotoManager");
    expect(editVisitDialog).not.toContain("<ReviewRatingCard");
    expect(editVisitDialog).not.toContain("<RatingInput");
    expect(editVisitDialog).toContain("Omdömet bevaras");
  });

  test("omdömesdialogerna visar bildvalet utan teknisk komprimeringscopy", () => {
    expect(addReviewDialog).toContain("<VisitPhotoField");
    expect(editDialog).toContain("<VisitPhotoField");
  });
});

describe("Issue #577 — stjärnorna är radiogrupper", () => {
  test("en tabbstopp per del och piltangenter byter betyg", () => {
    expect(ratingInput).toContain('role="radiogroup"');
    expect(ratingInput).toContain('role="radio"');
    expect(ratingInput).toContain("aria-checked={value === v}");
    expect(ratingInput).toContain("tabIndex={v === tabStop ? 0 : -1}");
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"]) {
      expect(ratingInput).toContain(`"${key}"`);
    }
    expect(ratingInput).toContain("focus-visible:ring-2");
    expect(ratingInput).not.toContain("aria-pressed");
  });
});
