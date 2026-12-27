import { expect, type Locator } from "@playwright/test";

/**
 * Hjälpare för Registrera besök i två steg (Issue #577). Steg 1 är det som
 * hände (dag, tillfälle, Hämtmat, deltagare) och steg 2 hur det var (betyg,
 * kommentar och bilder). Kvittot ersätter toasten och frågar om fler grupper.
 */

export async function chooseVisitDate(dialog: Locator, isoDate: string) {
  await dialog.getByRole("group", { name: "Dag" }).getByRole("button", { name: "Annat" }).click();
  await dialog.getByLabel("Datum", { exact: true }).fill(isoDate);
}

export async function chooseVisitMeal(dialog: Locator, label: string) {
  await dialog
    .getByRole("group", { name: "Tillfälle" })
    .getByRole("button", { name: label, exact: true })
    .click();
}

/** Fortsätt från steg 1 till steg 2 ("Hur var det?"). */
export async function continueToReview(dialog: Locator) {
  await dialog.getByRole("button", { name: "Fortsätt", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Hur var det?" })).toBeVisible();
}

export function visitComment(dialog: Locator): Locator {
  return dialog.getByLabel("Din kommentar");
}

export function saveVisitButton(dialog: Locator): Locator {
  return dialog.getByRole("button", { name: "Spara besök", exact: true });
}

/** Kvittot visas efter sparat besök; Klar stänger flödet. */
export async function expectVisitReceipt(dialog: Locator, placeName?: string) {
  await expect(
    dialog.getByRole("heading", {
      name: placeName ? `Besöket på ${placeName} är sparat` : /^Besöket på .+ är sparat$/,
    }),
  ).toBeVisible();
}

export async function finishVisitReceipt(dialog: Locator, placeName?: string) {
  await expectVisitReceipt(dialog, placeName);
  await dialog.getByRole("button", { name: "Klar", exact: true }).click();
  await expect(dialog).toBeHidden();
}
