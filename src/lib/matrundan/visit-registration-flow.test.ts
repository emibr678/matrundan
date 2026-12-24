import { describe, expect, test } from "bun:test";

import {
  commentPlaceholder,
  joinSwedishList,
  localIsoDate,
  othersCanAddLine,
  ratingProgressText,
  stepAfterGuide,
  stepAfterVisit,
  visitDateChoice,
  visitNeedsOccasionClassification,
  visitRegistrationHeader,
  visitWhenLabel,
} from "./visit-registration-flow";

const NOW = new Date(2026, 11, 23, 12, 0, 0);

describe("Issue #577 — stegen i Registrera besök", () => {
  test("klassificering krävs bara på plats, inte Hämtmat eller Ett glas, och bara när typ saknas", () => {
    expect(
      visitNeedsOccasionClassification({
        meal: "middag",
        isTakeaway: false,
        placeOccasionCount: 0,
      }),
    ).toBe(true);
    expect(
      visitNeedsOccasionClassification({ meal: "middag", isTakeaway: true, placeOccasionCount: 0 }),
    ).toBe(false);
    expect(
      visitNeedsOccasionClassification({ meal: "dryck", isTakeaway: false, placeOccasionCount: 0 }),
    ).toBe(false);
    expect(
      visitNeedsOccasionClassification({ meal: "lunch", isTakeaway: false, placeOccasionCount: 1 }),
    ).toBe(false);
  });

  test("förklaringen kommer före klassificeringen och betyget", () => {
    expect(stepAfterVisit({ scored: true, guideState: "guide", needsClassification: true })).toBe(
      "guide",
    );
    expect(stepAfterGuide({ needsClassification: true })).toBe("type");
    expect(stepAfterGuide({ needsClassification: false })).toBe("review");
    expect(stepAfterVisit({ scored: true, guideState: "ready", needsClassification: true })).toBe(
      "type",
    );
    expect(stepAfterVisit({ scored: true, guideState: "ready", needsClassification: false })).toBe(
      "review",
    );
  });

  test("medan förklaringens läge laddas visas aldrig stjärnorna", () => {
    expect(
      stepAfterVisit({ scored: true, guideState: "loading", needsClassification: false }),
    ).toBe("guide");
  });

  test("Ett glas går direkt till steg 2 utan förklaring eller klassificering", () => {
    expect(stepAfterVisit({ scored: false, guideState: "guide", needsClassification: false })).toBe(
      "review",
    );
  });

  test("rubrikraden följer designen och förloppet visar alltid två steg", () => {
    expect(visitRegistrationHeader("visit", true)).toEqual({
      title: "Registrera besök",
      subtitle: "Steg 1 av 2 · Nästa: betyg och kommentar",
      progress: { current: 1, total: 2 },
    });
    expect(visitRegistrationHeader("visit", false).subtitle).toBe(
      "Steg 1 av 2 · Nästa: kommentar och bilder",
    );
    expect(visitRegistrationHeader("guide", true)).toMatchObject({
      title: "Innan du sätter betyg",
      subtitle: "Visas bara första gången",
      progress: { current: 1, total: 2 },
    });
    expect(visitRegistrationHeader("type", true).subtitle).toBe("Typ av upplevelse");
    expect(visitRegistrationHeader("review", true)).toEqual({
      title: "Hur var det?",
      subtitle: "Steg 2 av 2",
      progress: { current: 2, total: 2 },
    });
    expect(visitRegistrationHeader("receipt", true).progress).toBeNull();
  });
});

describe("Issue #577 — texter i flödet", () => {
  test("raden om vilka som kan lägga till egna betyg", () => {
    expect(othersCanAddLine([], true)).toBeNull();
    expect(othersCanAddLine(["Sara"], true)).toBe("Sara kan lägga till sina egna betyg.");
    expect(othersCanAddLine(["Sara", "Jonas"], true)).toBe(
      "Sara och Jonas kan lägga till sina egna betyg.",
    );
    expect(othersCanAddLine(["Sara", "Jonas", "Maja"], false)).toBe(
      "Sara, Jonas och Maja kan lägga till sina egna kommentarer.",
    );
    expect(joinSwedishList(["A"])).toBe("A");
  });

  test("texten under stjärnorna", () => {
    expect(ratingProgressText(0, 4)).toBe("Helheten räknas ut från dina betyg.");
    expect(ratingProgressText(1, 4)).toBe("3 kvar, sedan räknas helheten ut.");
    expect(ratingProgressText(3, 3)).toBe("Helheten är snittet av dina betyg.");
  });

  test("platshållaren i kommentaren följer tillfället", () => {
    expect(commentPlaceholder(true)).toBe(
      "Vad åt du? Något som stack ut eller som du vill minnas …",
    );
    expect(commentPlaceholder(false)).toBe(
      "Vad drack du? Något som stack ut eller som du vill minnas …",
    );
  });

  test("datumvalet I dag, I går och Annat räknas i lokal tid", () => {
    expect(localIsoDate(0, NOW)).toBe("2026-12-23");
    expect(localIsoDate(-1, NOW)).toBe("2026-12-22");
    expect(localIsoDate(-23, NOW)).toBe("2026-11-30");
    expect(visitDateChoice("2026-12-23", NOW)).toBe("today");
    expect(visitDateChoice("2026-12-22", NOW)).toBe("yesterday");
    expect(visitDateChoice("2026-12-01", NOW)).toBe("other");
  });

  test("besökskortets sammanfattning", () => {
    expect(
      visitWhenLabel({ date: "2026-12-23", meal: "middag", isTakeaway: false, now: NOW }),
    ).toBe("I dag · Middag");
    expect(visitWhenLabel({ date: "2026-12-22", meal: "lunch", isTakeaway: true, now: NOW })).toBe(
      "I går · Lunch · hämtmat",
    );
    expect(visitWhenLabel({ date: "2026-12-23", meal: "dryck", isTakeaway: true, now: NOW })).toBe(
      "I dag · Ett glas",
    );
    expect(visitWhenLabel({ date: "2026-12-01", meal: "fika", isTakeaway: false, now: NOW })).toBe(
      "1 dec. · Fika",
    );
  });
});
