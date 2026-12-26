import { expect, test, type Page } from "@playwright/test";

// Issue #590: ställets sida är ett minne av stället. Bilderna kommer först, det
// praktiska ryms på en rad och pennan ändrar bara det som står bredvid den.

async function openPlace(page: Page, placeId: string) {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/exempel");
  await expect(page.getByText(/Exempelgrupp/).first()).toBeVisible();
  await page.goto(`/matstallen/${placeId}`);
  await expect(page.getByTestId("place-practical-info")).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
}

test("bilderna ligger överst, går att svepa mellan och öppnas stort", async ({ page }) => {
  await openPlace(page, "p3");
  const photos = page.getByRole("region", { name: "Gruppens bilder av stället" });
  await expect(photos.getByRole("button")).toHaveCount(3);
  await expect(photos.getByText("1 av 3")).toBeVisible();
  const heading = page.getByRole("heading", { name: "Tacoateljén", level: 1 });
  expect((await photos.boundingBox())!.y).toBeLessThan((await heading.boundingBox())!.y);
  // Stället är på tur: märket ligger på samma rad och orten kortas till området.
  const typeLine = page.getByTestId("place-type-and-locality");
  await expect(typeLine).toHaveText("Restaurang · Norrmalm, Stockholm");
  await expect(typeLine.getByText(", Stockholm")).toBeHidden();
  const [typeBox, statusBox] = await Promise.all([
    typeLine.boundingBox(),
    page.getByTestId("place-planning-status").boundingBox(),
  ]);
  expect(Math.abs(typeBox!.y - statusBox!.y)).toBeLessThanOrEqual(4);
  await expectNoHorizontalOverflow(page);

  await photos.evaluate((element) => element.scrollTo({ left: element.clientWidth }));
  const second = photos.getByRole("button", { name: /^Öppna bild 2 av 3/ });
  await expect(second).toBeInViewport({ ratio: 0.9 });
  await second.click();
  const viewer = page.getByRole("dialog", { name: "Bilder från stället" });
  await expect(viewer.getByText(/^För 2 veckor sedan · 2 av 3$/)).toBeVisible();
  await expect(viewer.getByText("Sams bild", { exact: true })).toBeVisible();
  // Det personen skrev ligger under bilden och täcker den inte.
  const comment = viewer.getByText("Bra tempo och generösa portioner.").nth(1);
  await expect(comment).toBeInViewport({ ratio: 1 });
  const openPhoto = viewer.getByAltText("Bild från Sam").nth(1);
  const photoBox = (await openPhoto.boundingBox())!;
  expect((await comment.boundingBox())!.y).toBeGreaterThanOrEqual(photoBox.y + photoBox.height);
  await viewer.getByRole("button", { name: "Nästa bild" }).click();
  await expect(viewer.getByText(/3 av 3$/)).toBeVisible();
  await expect(viewer.getByText("Kims bild", { exact: true })).toBeVisible();

  // Telefonens bakåtknapp stänger bilden och lämnar stället öppet.
  await page.goBack();
  await expect(viewer).toBeHidden();
  await expect(heading).toBeVisible();
});

test("bilden håller samma höjd på breda mobiler, så att betyget syns", async ({ page }) => {
  await openPlace(page, "p3");
  const photo = page
    .getByRole("region", { name: "Gruppens bilder av stället" })
    .getByRole("button")
    .first();
  for (const width of [360, 430]) {
    await page.setViewportSize({ width, height: 800 });
    const box = (await photo.boundingBox())!;
    expect(box.height).toBeGreaterThan(150);
    expect(box.height).toBeLessThanOrEqual(172);
    await expectNoHorizontalOverflow(page);
  }
});

test("en borttagen bild försvinner från ställets sida", async ({ page }) => {
  await openPlace(page, "p1");
  const photos = page.getByRole("region", { name: "Gruppens bilder av stället" });
  await photos.getByRole("button").click();
  const viewer = page.getByRole("dialog", { name: "Bild från stället" });
  await viewer.getByRole("button", { name: "Fler alternativ för din bild" }).click();
  await page.getByRole("menuitem", { name: "Ta bort din bild" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Ta bort bild" }).click();
  await expect(viewer).toBeHidden();
  await expect(photos).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Rundans Bistro", level: 1 })).toBeVisible();
});

test("utan bilder visas symbolen, och obekräftade tider står inte som dagens", async ({ page }) => {
  await openPlace(page, "p6");
  await page.getByRole("button", { name: "Öppet igen" }).click();
  await expect(page.getByRole("region", { name: "Gruppens bilder av stället" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Ändra symbol för/ })).toBeVisible();
  const hours = page.getByRole("button", { name: /^Öppettider: .*inte längre bekräftade/ });
  await expect(hours).toHaveText("Tider");
  await hours.click();
  await expect(page.getByTestId("place-opening-hours")).toContainText("senast bekräftad");
  await expectNoHorizontalOverflow(page);
});

test("en tid räcker för hela veckan när öppettider läggs till", async ({ page }) => {
  await openPlace(page, "p7");
  // Platsen är inte verifierad: ingen kartlänk, och det står vid adressen.
  await expect(page.getByRole("link", { name: /i Google Maps$/ })).toHaveCount(0);
  await expect(page.getByTestId("place-address")).toContainText("Plats ej verifierad");
  await expect(page.getByRole("button", { name: "Ändra webbplats och öppettider" })).toHaveCount(0);

  await page.getByRole("button", { name: "Lägg till öppettider" }).click();
  const dialog = page.getByRole("dialog", { name: "Webbplats och öppettider" });
  await dialog.getByLabel("Måndag").fill("Stängt");
  await expect(dialog.getByRole("button", { name: /alla dagar$/ })).toHaveCount(0);
  await dialog.getByLabel("Måndag").fill("11:30–14, 17–22");
  await dialog.getByRole("button", { name: "Använd 11:30–14, 17–22 alla dagar" }).click();
  await expect(dialog.getByLabel("Söndag")).toHaveValue("11:30–14, 17–22");
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();

  // Två pass ryms på två rader utan att klippas.
  const hours = page.getByRole("button", { name: "Öppettider: 11:30–14, 17–22" });
  await expect(hours).toBeVisible();
  expect(await hours.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expectNoHorizontalOverflow(page);

  await page.getByRole("button", { name: "Ändra webbplats och öppettider" }).click();
  await expect(
    dialog.getByRole("button", { name: /^Öppettider: Alla dagar 11:30–14, 17–22/ }),
  ).toBeVisible();
});

test("ett stängt ställe märks i listan, behåller minnena och kan öppnas igen", async ({ page }) => {
  await openPlace(page, "p6");
  await expect(page.getByTestId("place-closed-badge")).toHaveText("Stängt för gott");
  await expect(page.getByText("Era minnen finns kvar.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Öppettider:/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Föreslå som nästa stopp" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrera besök igen" })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page.goto("/matstallen");
  await expect(page.getByTestId("place-closed-badge")).toHaveCount(1);
  await expect(page.getByTestId("place-closed-badge")).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page
    .getByRole("link", { name: /Köttbulleklubben/ })
    .last()
    .click();
  await page.getByRole("button", { name: "Öppet igen" }).click();
  await expect(page.getByText("Tack! Nu är stället öppet igen.")).toBeVisible();
  await expect(page.getByTestId("place-closed-badge")).toHaveCount(0);
});

test("ett ja på att stället har stängt visar märket, och frågan är borta", async ({ page }) => {
  await openPlace(page, "p8");
  const question = page.getByRole("group", { name: "Har stället stängt för gott?" });
  await expect(page.getByTestId("place-question")).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await question.getByRole("button", { name: "Ja" }).click();
  await expect(page.getByText("Tack! Nu syns det att stället har stängt.")).toBeVisible();
  await expect(question).toHaveCount(0);
  await expect(page.getByTestId("place-closed-badge")).toBeVisible();
  await expect(page.getByRole("button", { name: "Öppet igen" })).toBeVisible();
});
