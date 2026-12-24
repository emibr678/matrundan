import { expect, test, type Locator, type Page } from "@playwright/test";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAD0lEQVR4nGP4z8DAwMAAAAYAAeIhvDMAAAAASUVORK5CYII=",
  "base64",
);

async function expectNoHorizontalOverflow(page: Page, context: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth, `${context} ska inte ha horisontell overflow`).toBeLessThanOrEqual(
    overflow.clientWidth + 1,
  );
}

async function expectNoLocatorOverflow(locator: Locator, context: string) {
  const overflow = await locator.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(overflow.scrollWidth, `${context} ska inte ha horisontell overflow`).toBeLessThanOrEqual(
    overflow.clientWidth + 1,
  );
}

test.use({ viewport: { width: 360, height: 800 } });

test("exempelgruppen samlar 3+ deltagaromdömen och låter Alex komplettera samma besök", async ({
  page,
}) => {
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.goto("/matstallen/p3?visit=v2");

  const visitDialog = page.getByRole("dialog").first();
  await expect(visitDialog.getByRole("heading", { name: "Tacoateljén" })).toBeVisible();
  const reviewSection = visitDialog.locator('section[aria-labelledby="visit-reviews-v2"]');
  await expect(reviewSection).toBeVisible();
  await expect(
    visitDialog.locator("[data-group-summary]").getByText("3 omdömen", { exact: true }),
  ).toBeVisible();
  await expect(
    reviewSection.locator('[data-review-id="review-v2-sam"]').getByText("Sam", { exact: true }),
  ).toBeVisible();
  await expect(
    reviewSection.locator('[data-review-id="review-v2-kim"]').getByText("Kim", { exact: true }),
  ).toBeVisible();
  await expect(
    reviewSection.locator('[data-review-id="review-v2-noor"]').getByText("Noor", { exact: true }),
  ).toBeVisible();
  await expect(
    reviewSection.getByText("Den här dolda kommentaren får inte visas i exempelgruppen."),
  ).toHaveCount(0);
  await expect(visitDialog.getByText("Kommentar från gänget", { exact: true })).toHaveCount(0);
  await expect(visitDialog.getByText("Din synlighet", { exact: true })).toHaveCount(0);
  // Knappen ligger fast längst ner, och det egna ansiktet leder till samma flöde.
  const addOwnReview = visitDialog.getByRole("button", { name: "Lägg till ditt omdöme" });
  await expect(addOwnReview).toHaveCount(1);
  await expect(addOwnReview).toBeInViewport();
  await expect(visitDialog.getByRole("button", { name: "Din tur att lämna omdöme" })).toBeVisible();
  await expectNoLocatorOverflow(visitDialog, "Tacoateljéns besöksdetalj");
  await expectNoHorizontalOverflow(page, "Tacoateljéns besöksdetalj på 360 px");

  await addOwnReview.click();
  const reviewDialog = page.getByRole("dialog").last();
  await expect(reviewDialog.getByRole("heading", { name: "Ditt omdöme" })).toBeVisible();
  await expect(reviewDialog.getByText(/Helhetsbetyget räknas automatiskt/)).toHaveCount(0);
  await expect(reviewDialog.getByText("Betygsätt som", { exact: true })).toBeVisible();
  await expect(
    reviewDialog.getByRole("img", { name: "Helheten räknas ut när alla betyg är satta" }),
  ).toBeVisible();
  await expect(reviewDialog.getByText(/komprimeras/i)).toHaveCount(0);
  for (const dimension of ["Smak", "Service", "Prisvärdhet", "Atmosfär"]) {
    await reviewDialog.getByRole("radio", { name: `${dimension}: 5 av 5` }).click();
  }
  await reviewDialog.getByLabel("Din kommentar").fill("Mitt eget minne från kvällen.");
  await expect(
    reviewDialog.getByRole("button", { name: "Lägg till bilder", exact: true }),
  ).toBeVisible();
  await reviewDialog.getByLabel("Välj bild från besöket").setInputFiles({
    name: "taco-minne.png",
    mimeType: "image/png",
    buffer: PNG_1PX,
  });
  await expect(reviewDialog.getByAltText("Vald bild", { exact: true })).toBeVisible();
  await expectNoLocatorOverflow(reviewDialog, "Ditt omdöme med bildfält");
  await reviewDialog.getByRole("button", { name: "Spara omdöme" }).click();

  await expect(page.getByText("Ditt omdöme är tillagt.")).toBeVisible();
  await expect(
    visitDialog.locator("[data-group-summary]").getByText("4 omdömen", { exact: true }),
  ).toBeVisible();
  await expect(addOwnReview).toHaveCount(0);
  await expect(reviewSection.getByText("Mitt eget minne från kvällen.")).toBeVisible();
  const ownReview = reviewSection
    .locator("[data-review-id]")
    .filter({ hasText: "Mitt eget minne från kvällen." });
  // Alla fyra delbetyg finns på en rad per person under Visa allas betyg.
  await visitDialog.getByRole("button", { name: "Visa allas betyg" }).click();
  const ownRatingRow = visitDialog.locator('[data-rating-row="m1"]');
  await expect(ownRatingRow.getByText(/^(Smak|Service|Prisvärt|Atmosfär) 5$/)).toHaveCount(4);
  await expect(
    ownReview.getByRole("button", {
      name: /Lägg till reaktion/,
    }),
  ).toHaveCount(0);
  const editReviewButton = reviewSection.getByRole("button", {
    name: "Ändra ditt omdöme",
  });
  await expect(editReviewButton).toBeVisible();

  const ownPhoto = visitDialog
    .getByRole("region", { name: "Bilder från besöket" })
    .getByRole("group", { name: "Din bild" });
  await expect(ownPhoto).toHaveCount(1);
  // Dina bilder ligger först, i samma ordning som ansiktena.
  await expect(ownPhoto).toBeInViewport();

  await editReviewButton.click();
  let editReviewDialog = page.getByRole("dialog", {
    name: "Redigera ditt omdöme",
  });
  await expect(editReviewDialog.getByAltText("Din bild 1", { exact: true })).toBeVisible();
  await expect(editReviewDialog.getByRole("button", { name: "Byt bild 1" })).toBeVisible();
  await expectNoLocatorOverflow(editReviewDialog, "Redigera omdöme med befintlig bild");

  await editReviewDialog.getByRole("button", { name: "Ta bort bild 1", exact: true }).click();
  const removalMessage = "När du sparar tas den markerade bilden bort överallt där den visas.";
  await expect(editReviewDialog.getByText(removalMessage, { exact: true })).toBeVisible();
  const undoRemoval = editReviewDialog.getByRole("button", { name: "Ångra ändring av bild 1" });
  await expect(undoRemoval).toBeVisible();
  await editReviewDialog.getByRole("button", { name: "Stäng" }).click();
  await page
    .getByRole("alertdialog", { name: "Släng utkastet?" })
    .getByRole("button", { name: "Släng" })
    .click();

  await expect(ownPhoto).toHaveCount(1);

  await editReviewButton.click();
  editReviewDialog = page.getByRole("dialog", { name: "Redigera ditt omdöme" });
  await editReviewDialog.getByRole("button", { name: "Ta bort bild 1", exact: true }).click();
  await editReviewDialog.getByRole("button", { name: "Spara bilder", exact: true }).click();

  await expect(page.getByText("Bildändringarna är sparade.")).toBeVisible();
  await expect(ownPhoto).toHaveCount(0);
  const editBox = await editReviewButton.boundingBox();
  expect(editBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  await expectNoLocatorOverflow(visitDialog, "kompletterat fleromdömesscenario");
});

test("historiskt 3D-omdöme är komplett och Atmosfär läggs till först vid sparning", async ({
  page,
}) => {
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.goto("/matstallen/p1?visit=v10");

  const visitDialog = page.getByRole("dialog").filter({
    has: page.getByRole("heading", { name: "Rundans Bistro" }),
  });
  const reviewSection = page.locator('section[aria-labelledby="visit-reviews-v10"]');
  const historicalReview = reviewSection.locator('[data-review-id="review-v10-alex"]');

  await expect(historicalReview.locator("[data-review-rating]")).toContainText("4,7");
  // Inget omdöme har Atmosfär än, så delbetyget syns varken i snittet eller per person.
  const groupSummary = page.locator("[data-group-summary]");
  await expect(groupSummary.getByText("Smak", { exact: true })).toBeVisible();
  await expect(groupSummary.getByText("Atmosfär", { exact: true })).toHaveCount(0);

  await historicalReview.getByRole("button", { name: "Ändra ditt omdöme" }).click();
  let editDialog = page.getByRole("dialog", { name: "Redigera ditt omdöme" });

  await expect(editDialog.getByText("Äldre detaljbetyg (frivilligt)")).toHaveCount(0);
  await expect(editDialog.getByRole("button", { name: /Atmosfär:/ })).toHaveCount(0);
  await expect(editDialog.getByRole("img", { name: "Helhet 4,7 av 5" })).toBeVisible();
  const scoreFields = editDialog.getByRole("group", { name: "Detaljbetyg" });
  await expect(scoreFields.getByText("Ingick inte i betyget när omdömet skapades.")).toBeVisible();
  await expect(scoreFields.getByRole("button", { name: "Lägg till Atmosfär" })).toBeVisible();
  await expectNoLocatorOverflow(editDialog, "historiskt 3D-omdöme");

  await scoreFields.getByRole("button", { name: "Lägg till Atmosfär" }).click();
  await expect(editDialog.getByRole("radio", { name: "Atmosfär: 3 av 5" })).toBeVisible();
  await expect(
    scoreFields.getByText(
      "När du sparar läggs Atmosfär till i omdömet och helhetsbetyget räknas om.",
    ),
  ).toBeVisible();
  await editDialog.getByRole("radio", { name: "Atmosfär: 3 av 5" }).click();
  await expect(editDialog.getByRole("img", { name: "Helhet 4,3 av 5" })).toBeVisible();

  await scoreFields.getByRole("button", { name: "Ångra", exact: true }).click();
  await expect(editDialog.getByRole("button", { name: /Atmosfär:/ })).toHaveCount(0);
  await expect(editDialog.getByRole("img", { name: "Helhet 4,7 av 5" })).toBeVisible();

  await scoreFields.getByRole("button", { name: "Lägg till Atmosfär" }).click();
  await editDialog.getByRole("radio", { name: "Atmosfär: 3 av 5" }).click();
  await expectNoLocatorOverflow(editDialog, "frivillig Atmosfär-komplettering");
  await expectNoHorizontalOverflow(page, "frivillig Atmosfär-komplettering på 360 px");
  await editDialog.getByRole("button", { name: "Spara omdöme" }).click();

  const upgradeConfirmation = page.getByRole("alertdialog", { name: "Lägga till Atmosfär?" });
  await expect(upgradeConfirmation).toBeVisible();
  await expect(
    upgradeConfirmation.getByText(
      "När du sparar blir Atmosfär en permanent del av omdömet och helhetsbetyget räknas om. Du kan ändra betyget senare, men inte ta bort Atmosfär igen.",
    ),
  ).toBeVisible();
  await expectNoLocatorOverflow(upgradeConfirmation, "bekräfta modelluppgradering");
  await upgradeConfirmation.getByRole("button", { name: "Avbryt" }).click();
  await expect(editDialog).toBeVisible();
  await expect(editDialog.getByRole("img", { name: "Helhet 4,3 av 5" })).toBeVisible();
  await expect(historicalReview.locator("[data-review-rating]")).toContainText("4,7");

  await editDialog.getByRole("button", { name: "Spara omdöme" }).click();
  await page
    .getByRole("alertdialog", { name: "Lägga till Atmosfär?" })
    .getByRole("button", { name: "Lägg till och spara" })
    .click();

  await expect(page.getByText("Ditt omdöme är uppdaterat.")).toBeVisible();
  await expect(historicalReview.locator("[data-review-rating]")).toContainText("4,3");
  await expect(groupSummary.getByText("Atmosfär", { exact: true })).toBeVisible();

  await historicalReview.getByRole("button", { name: "Ändra ditt omdöme" }).click();
  editDialog = page.getByRole("dialog", { name: "Redigera ditt omdöme" });
  await expect(editDialog.getByRole("button", { name: "Lägg till Atmosfär" })).toHaveCount(0);
  await expect(editDialog.getByRole("radio", { name: "Atmosfär: 3 av 5" })).toBeVisible();
});

test("historiskt helhetsbetyg utan detaljbetyg visas stabilt och kan kommenteras", async ({
  page,
}) => {
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.goto("/matstallen/p1?visit=v8");

  const visitDialog = page.getByRole("dialog").first();
  const reviewSection = visitDialog.getByRole("region", { name: "Omdömen", exact: true });
  const historicalReview = reviewSection.locator('[data-review-id="review-v8-alex"]');

  await expect(historicalReview.locator("[data-review-rating]")).toContainText("4,0");
  await historicalReview.getByRole("button", { name: "Ändra ditt omdöme" }).click();

  const editDialog = page.getByRole("dialog", { name: "Redigera ditt omdöme" });
  await expect(editDialog.getByText("Rundans Bistro", { exact: true })).toBeVisible();
  await expect(
    editDialog.getByText("Det här är ett äldre omdöme där bara helhetsbetyget sparades.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    editDialog.getByText(
      "Det äldre helhetsbetyget behålls som sparat eftersom detaljbetyg saknas.",
    ),
  ).toHaveCount(0);
  await expect(editDialog.getByRole("group", { name: "Detaljbetyg" })).toHaveCount(0);
  await expect(editDialog.getByRole("button", { name: "Lägg till Atmosfär" })).toHaveCount(0);
  await expect(editDialog.getByRole("img", { name: "Helhet 4,0 av 5" })).toBeVisible();

  await editDialog
    .getByLabel("Din kommentar")
    .fill("Kommentaren går att uppdatera utan att historiska betyg hittas på.");
  await expectNoLocatorOverflow(editDialog, "historiskt helhetsbetyg utan detaljbetyg");
  await expectNoHorizontalOverflow(page, "historiskt helhetsbetyg utan detaljbetyg på 360 px");
  await editDialog.getByRole("button", { name: "Spara omdöme" }).click();

  await expect(page.getByText("Ditt omdöme är uppdaterat.")).toBeVisible();
  await expect(
    historicalReview.getByText(
      "Kommentaren går att uppdatera utan att historiska betyg hittas på.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(historicalReview.locator("[data-review-rating]")).toContainText("4,0");
});
