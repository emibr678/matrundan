import { expect, test } from "@playwright/test";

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
