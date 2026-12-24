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
const demoAddReviewDialog = readFileSync(
  resolve(root, "src/components/matrundan/DemoAddVisitReviewDialog.tsx"),
  "utf8",
);
const scoreFields = readFileSync(
  resolve(root, "src/components/matrundan/ReviewScoreFields.tsx"),
  "utf8",
);
const modelNotice = readFileSync(
  resolve(root, "src/components/matrundan/ReviewModelNotice.tsx"),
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
const reviewEditFields = readFileSync(
  resolve(root, "src/components/matrundan/ReviewEditFields.tsx"),
  "utf8",
);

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
    for (const source of [addReviewDialog, demoAddReviewDialog]) {
      expect(source).toContain("classificationActive");
      expect(source).toContain("saveClassificationAndContinue");
      expect(source).toContain("useOccasionClassification");
      expect(source).toContain("<OccasionClassificationStep");
      expect(source).toContain("Spara och fortsätt");
      expect(source).toContain("!isTakeaway && placeOccasions.length === 0");
      expect(source).toContain("classification.notice");
      expect(source).not.toContain("updatePlaceMetadata");
      expect(source).not.toContain("Hur skulle ni beskriva matupplevelsen?");
    }
    expect(occasionClassificationHook).toContain("setPlaceOccasionsIfMissing");
    expect(occasionClassificationStep).toContain("occasionClassificationHeading(placeName)");
    expect(occasionClassificationStep).toContain("occasionClassificationIntro(groupName)");
    expect(occasionClassificationStep).toContain("OCCASION_DESCRIPTION[occasion]");
    expect(occasionClassificationStep).toContain("atLimit && !active");
    expect(occasionClassificationStep).toContain("Så fungerar det");
    expect(addReviewDialog).not.toContain("Valfritt – välj vad stället passar för");
    expect(demoAddReviewDialog).not.toContain("Valfritt – välj vad stället passar för");
  });

  test("första omdömesguiden är ett separat steg före klassificering och stjärnor", () => {
    const copy = normalizedSourceText(firstReviewGuidance);

    expect(copy).toContain("Kul att du ska lämna ditt första omdöme!");
    expect(firstReviewGuidance).toContain("{OCCASION_CONTRAST_EXAMPLE}");
    expect(copy).toContain("Tre typer av matupplevelser");
    expect(copy).toContain("Ett matställe kan beskrivas med en eller två av dem.");
    expect(firstReviewGuidance).toContain("showConclusion={false}");
    expect(firstReviewGuidance).toContain("Jag förstår");
    expect(reviewContextGate).toContain("USER_GUIDANCE.reviewContext");
    expect(reviewContextGate).toContain('ReviewContextGateState = "ready" | "loading" | "guide"');
    expect(addReviewDialog).toContain("useReviewContextGate");
    expect(visitRegistrationDraft).toContain("useReviewContextGate");
    expect(firstReviewGuidance).toContain("export function FirstReviewIntro");
    expect(visitRegistrationSteps).toContain("<FirstReviewIntro />");
    expect(addReviewDialog).toContain("firstGuidanceActive");
    expect(addReviewDialog).toContain("classificationActive");
  });

  test("helhetsbetyget presenteras som härlett i stället för separat input", () => {
    expect(scoreFields).toContain("Helhetsbetyg");
    expect(scoreFields).toContain("contextOccasions");
    expect(scoreFields).toContain("<OccasionSummary");
    expect(scoreFields).not.toContain("ReviewContextHelp");
    expect(scoreFields).not.toContain("Om betygen");
    expect(scoreFields).toContain("deriveReviewOverall");
    expect(scoreFields).toContain('label="Atmosfär"');
    expect(scoreFields).toContain("— / 5");
    expect(scoreFields).toContain("showEmpty");
  });

  test("Hämtmat och Snabbt & enkelt använder samma Varför-mönster", () => {
    expect(modelNotice).toContain("Varför ingår inte Atmosfär vid Hämtmat?");
    expect(modelNotice).toContain("OCCASION_LABEL.snabbt");
    expect(modelNotice).toContain("OCCASION_LABEL.avslappnat");
    expect(modelNotice).toContain("OCCASION_LABEL.middag");
    expect(modelNotice).toContain("<strong");
    expect(modelNotice).toContain("Varför räknas inte Atmosfär?");
    expect(modelNotice).toContain("inte en del av just den");
    expect(modelNotice).toContain("besöksupplevelsen och räknas inte in i helhetsbetyget");
    expect(modelNotice).toContain("mindre avgörande för");
    expect(modelNotice).toContain("helhetsupplevelsen");
    expect(modelNotice).toContain("en enklare atmosfär är mer");
    expect(modelNotice).toContain("förväntad");

    for (const source of [addReviewDialog, demoAddReviewDialog, reviewEditFields]) {
      expect(source).toContain("<ReviewScoreFields");
      expect(source).not.toContain("Atmosfär ingår inte vid Hämtmat.");
      expect(source).not.toContain("Atmosfär ingår inte för Snabbt & enkelt.");
    }
    // Registrera besök (#577) förklarar modellen via hjälpknappen (CircleHelp) vid "Betygsätt som".
    expect(visitRegistrationSteps).toContain("Betygsätts på smak, service och");
    expect(visitRegistrationSteps).toContain("Betygsätt som");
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
    expect(occasionPicker).toContain("OccasionSummary");
    expect(occasionPicker).toContain("<OccasionGuide compact");
    expect(occasionPicker).toContain("min-h-14");
  });

  test("3D-reviews använder ordinarie härlett flöde och explicit modelluppgradering", () => {
    expect(editDialog).toContain("canUpgradeReviewModelWithAtmosphere");
    expect(editDialog).toContain("upgradeOwnReviewModel");
    expect(editDialog).toContain("modelUpgrade={");
    expect(scoreFields).toContain("Ingick inte i betyget när omdömet skapades.");
    expect(scoreFields).toContain("Lägg till Atmosfär");
    expect(scoreFields).toContain(
      "När du sparar läggs Atmosfär till i omdömet och helhetsbetyget räknas om.",
    );
    expect(scoreFields).toContain("Ångra");
    expect(editDialog).toContain("Lägga till Atmosfär?");
    expect(editDialog).toContain("Lägg till och spara");
    expect(editDialog).toContain("inte ta bort Atmosfär igen");
    expect(reviewEditFields).not.toContain("Äldre detaljbetyg (frivilligt)");
    expect(reviewEditFields).not.toContain('label="Helhetsbetyg"');
  });

  test("omdöme och besöksbild redigeras separat från den gemensamma besökshändelsen", () => {
    expect(editDialog).toContain("<ReviewEditFields");
    expect(editVisitDialog).not.toContain("<ReviewEditFields");
    expect(editVisitDialog).not.toContain("<VisitPhotoManager");
    expect(editVisitDialog).not.toContain("<ReviewScoreFields");
    expect(editVisitDialog).not.toContain("<RatingInput");
    expect(editVisitDialog).toContain("Omdömet bevaras");
  });

  test("omdömesdialogerna visar bildvalet utan teknisk komprimeringscopy", () => {
    expect(addReviewDialog).toContain("<VisitPhotoField");
    expect(demoAddReviewDialog).toContain("<VisitPhotoField");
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
