import { describe, expect, test } from "bun:test";

import type { PracticalInfoSaveOutcome } from "./practical-info";
import { practicalInfoSaveMessage } from "./practical-info-save-message";

const saved = (website: PracticalInfoSaveOutcome, openingHours: PracticalInfoSaveOutcome) => ({
  website,
  openingHours,
  updatedAt: null,
});
const live = { browserOnly: false };

describe("practicalInfoSaveMessage", () => {
  test("tackar kort, utan att förklara hur uppgifterna fördelas", () => {
    for (const outcome of ["shared", "already_known"] as const) {
      expect(practicalInfoSaveMessage(saved(outcome, "unchanged"), live)).toEqual({
        title: "Tack! Nu är det ändrat.",
      });
    }
  });

  test("en borttagen uppgift kallas inte ändrad", () => {
    expect(practicalInfoSaveMessage(saved("cleared", "unchanged"), live).title).toBe(
      "Tack! Uppgiften är borttagen.",
    );
    expect(practicalInfoSaveMessage(saved("cleared", "shared"), live).title).toBe(
      "Tack! Nu är det ändrat.",
    );
  });

  test("en länk som inte kan visas för andra sägs rakt ut", () => {
    expect(practicalInfoSaveMessage(saved("local", "unchanged"), live).description).toBe(
      "Länken visas bara för gruppen.",
    );
  });

  test("exempelgruppen lovar inget utanför webbläsaren", () => {
    expect(
      practicalInfoSaveMessage(saved("unchanged", "local"), { browserOnly: true }).description,
    ).toContain("bara i webbläsaren");
  });

  test("inget ändrat", () => {
    expect(practicalInfoSaveMessage(saved("unchanged", "unchanged"), live).title).toBe(
      "Inga ändringar att spara.",
    );
  });
});
