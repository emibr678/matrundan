import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";
import {
  continueToReview,
  expectVisitReceipt,
  finishVisitReceipt,
  saveVisitButton,
  visitComment,
} from "../helpers/visit-registration";

test.use({ viewport: { width: 360, height: 800 } });

test("deltagarnas bilder behåller eget ägarskap i samma besök", async ({ page }) => {
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.goto("/matstallen/p2?visit=v1");

  const visitDialog = page.getByRole("dialog").first();
  await expect(visitDialog.getByRole("heading", { name: "Kardemummaköket" })).toBeVisible();

  const gallery = visitDialog.getByRole("region", { name: "Bilder från besöket" });
  await expect(gallery).toBeVisible();
  await expect(gallery.getByRole("group")).toHaveCount(2);
  await expect(gallery.getByRole("group").first()).toHaveAccessibleName("Din bild");
  await expect(gallery.getByRole("group").last()).toHaveAccessibleName("Robins bild");
  // Besökskortet är till för att titta. Bilderna hanteras i den stora visningen.
  await expect(gallery.getByRole("button", { name: /bildalternativ|Byt bild/ })).toHaveCount(0);

  await visitDialog.getByRole("button", { name: "Visa Robins bilder stort" }).click();
  const viewer = page.getByRole("dialog", { name: "Bilder från besöket" });
  await expect(viewer.getByText("Robins bild", { exact: true })).toBeVisible();
  await expect(viewer.getByText("2 av 2", { exact: true })).toBeVisible();
  await viewer.getByRole("button", { name: "Fler bildalternativ för Robin" }).click();
  await expect(page.getByRole("menuitem", { name: "Dela din bild" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Ta bort bild" }).click();
  const deleteRobinPhoto = page.getByRole("alertdialog");
  await expect(
    deleteRobinPhoto.getByRole("heading", { name: "Ta bort Robins bild?" }),
  ).toBeVisible();
  await expect(deleteRobinPhoto).toContainText(
    "Bilden försvinner från besöket för hela gruppen. Det går inte att ångra.",
  );
  await deleteRobinPhoto.getByRole("button", { name: "Avbryt" }).click();

  await viewer.getByRole("button", { name: "Föregående bild" }).click();
  await expect(viewer.getByText("Din bild", { exact: true })).toBeVisible();
  await viewer.getByRole("button", { name: "Fler alternativ för din bild" }).click();
  await expect(page.getByRole("menuitem", { name: "Ta bort din bild" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);

  const overflow = await visitDialog.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
});

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAD0lEQVR4nGP4z8DAwMAAAAYAAeIhvDMAAAAASUVORK5CYII=",
  "base64",
);

test("ett besöksfoto sparas privat i demosessionen och kan tas bort", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen/p2?demo=1");
  await page.evaluate(() => {
    localStorage.removeItem("matrundan.state.v1");
    sessionStorage.clear();
  });
  await page.goto("/matstallen/p2?demo=1");

  await page.getByRole("button", { name: "Registrera besök" }).first().click();
  const visitDialog = page.getByRole("dialog", { name: "Registrera besök" });
  await expect(visitDialog).toBeVisible();
  await continueToReview(visitDialog);
  await visitDialog.getByLabel("Välj bild från besöket").setInputFiles({
    name: "fredagsfika.png",
    mimeType: "image/png",
    buffer: PNG_1PX,
  });
  await expect(visitDialog.getByAltText("Vald bild")).toBeVisible();
  const save = saveVisitButton(visitDialog);
  await expect(save).toBeEnabled();
  const comment = visitComment(visitDialog);
  await comment.fill("En fin kväll");
  for (const dimension of ["Smak", "Service", "Prisvärdhet"]) {
    await visitDialog.getByRole("radio", { name: `${dimension}: 4 av 5` }).click();
    await expect(save).toBeDisabled();
  }
  await expect(visitDialog.getByText(/Fyll i alla betyg/)).toBeVisible();
  await expect(visitDialog.getByText("1 kvar, sedan räknas helheten ut.")).toBeVisible();
  await visitDialog.getByRole("button", { name: "Rensa", exact: true }).click();
  await expect(save).toBeEnabled();
  await expect(comment).toHaveValue("En fin kväll");
  await expect(visitDialog.getByAltText("Vald bild")).toBeVisible();
  for (const dimension of ["Smak", "Service", "Prisvärdhet", "Atmosfär"]) {
    await visitDialog.getByRole("radio", { name: `${dimension}: 4 av 5` }).click();
  }
  await expect(save).toBeEnabled();
  await expectNoHorizontalOverflow(page, "Besöksdialog med bildförhandsvisning");

  await save.click();
  await expectVisitReceipt(visitDialog);
  await expect(visitDialog.getByText("1 bild", { exact: true })).toBeVisible();
  await finishVisitReceipt(visitDialog);

  const newestVisit = page.getByRole("link", { name: /Öppna besöket/ }).first();
  await expect(newestVisit).toBeVisible();
  await newestVisit.click();
  const ownPhoto = page
    .getByRole("region", { name: "Bilder från besöket" })
    .getByRole("group", { name: "Din bild" });
  await expect(ownPhoto).toBeVisible();
  await expectNoHorizontalOverflow(page, "Besöksdetalj med foto");

  await page.goto("/matstallen/p2?demo=1");
  await page
    .getByRole("link", { name: /Öppna besöket/ })
    .first()
    .click();
  await expect(ownPhoto).toBeVisible();

  await ownPhoto.getByRole("button", { name: /^Öppna bild/ }).click();
  const viewer = page.getByRole("dialog", { name: "Bild från besöket", exact: true });
  await expect(viewer.getByAltText(/Bild från/)).toBeVisible();
  await viewer.getByRole("button", { name: "Fler alternativ för din bild" }).click();
  await page.getByRole("menuitem", { name: "Ta bort din bild" }).click();
  const confirmDelete = page.getByRole("alertdialog");
  await expect(confirmDelete.getByRole("heading", { name: "Ta bort din bild?" })).toBeVisible();
  await expect(confirmDelete.getByText(/Det går inte att ångra/)).toBeVisible();
  await confirmDelete.getByRole("button", { name: "Ta bort bild" }).click();
  // Sista bilden borta: den stora visningen stängs och besöket står kvar.
  await expect(viewer).toHaveCount(0);
  await expect(ownPhoto).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ändra ditt omdöme" })).toBeVisible();
});
