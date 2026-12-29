import { type Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

import {
  chooseVisitDate,
  chooseVisitMeal,
  continueToReview,
  finishVisitReceipt,
  saveVisitButton,
} from "../helpers/visit-registration";

function demoDateDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function openKnownDuplicate(page: Page) {
  await page.goto("/matstallen/p2?demo=1");
  await page.evaluate(() => {
    localStorage.removeItem("matrundan.state.v1");
    sessionStorage.clear();
  });
  await page.goto("/matstallen/p2?demo=1");

  await page.getByRole("button", { name: "Registrera besök" }).first().click();
  const visitDialog = page.getByRole("dialog", { name: "Registrera besök" });
  await expect(visitDialog).toBeVisible();
  await chooseVisitDate(visitDialog, demoDateDaysAgo(5));
  await chooseVisitMeal(visitDialog, "Fika");
  await continueToReview(visitDialog);
  for (const dimension of ["Smak", "Service", "Prisvärdhet", "Atmosfär"]) {
    await visitDialog.getByRole("radio", { name: `${dimension}: 4 av 5` }).click();
  }
  await saveVisitButton(visitDialog).click();

  const duplicatePrompt = page.getByRole("alertdialog", {
    name: "Det här besöket verkar redan finnas",
  });
  await expect(duplicatePrompt).toBeVisible();
  return { visitDialog, duplicatePrompt };
}

test("dubblettprompten återanvänder samma demobesök på 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { duplicatePrompt } = await openKnownDuplicate(page);

  await expect(duplicatePrompt).toContainText("Du har redan ett besök");
  // Flera likvärdiga val: rubriken får fokus och valen står i läsordning (#578).
  await expect(
    duplicatePrompt.getByRole("heading", { name: "Det här besöket verkar redan finnas" }),
  ).toBeFocused();
  const choices = [
    duplicatePrompt.getByRole("button", { name: "Öppna och komplettera besöket" }),
    duplicatePrompt.getByRole("button", { name: "Det var ett annat besök" }),
    duplicatePrompt.getByRole("button", { name: "Avbryt" }),
  ];
  const tops = [];
  for (const choice of choices) {
    await expect(choice).toBeInViewport();
    tops.push((await choice.boundingBox())!.y);
  }
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  await expectNoHorizontalOverflow(page, "Dubblettprompt 360 px");

  await duplicatePrompt.getByRole("button", { name: "Öppna och komplettera besöket" }).click();
  await expect(page).toHaveURL(/\/matstallen\/p2\?.*visit=v1/);
});

test("ett uttryckligen separat besök kan registreras från dubblettprompten på desktop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { visitDialog, duplicatePrompt } = await openKnownDuplicate(page);

  // Systemets bakåt stänger bara frågan, inte steget under.
  await page.goBack();
  await expect(duplicatePrompt).toBeHidden();
  await expect(visitDialog.getByRole("radio", { name: "Smak: 4 av 5" })).toBeChecked();
  await saveVisitButton(visitDialog).click();
  await expect(duplicatePrompt).toBeVisible();

  await duplicatePrompt.getByRole("button", { name: "Avbryt" }).click();
  await expect(duplicatePrompt).toBeHidden();
  await expect(visitDialog).toBeVisible();
  await expect(visitDialog.getByRole("radio", { name: "Smak: 4 av 5" })).toBeChecked();

  await saveVisitButton(visitDialog).click();
  await expect(duplicatePrompt).toBeVisible();
  await expectNoHorizontalOverflow(page, "Dubblettprompt desktop");
  await duplicatePrompt.getByRole("button", { name: "Det var ett annat besök" }).click();
  await finishVisitReceipt(visitDialog);
});
