import { expect, test, type Page } from "@playwright/test";

import {
  continueToReview,
  expectVisitReceipt,
  finishVisitReceipt,
  saveVisitButton,
} from "./helpers/visit-registration";

async function expectNoHorizontalOverflow(page: Page, context: string) {
  const metrics = await page.evaluate(() => ({
    documentClientWidth: document.documentElement.clientWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
    bodyClientWidth: document.body.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));

  expect(
    metrics.documentScrollWidth,
    `${context}: dokumentet får inte ha horisontell overflow`,
  ).toBeLessThanOrEqual(metrics.documentClientWidth);
  expect(
    metrics.bodyScrollWidth,
    `${context}: body får inte ha horisontell overflow`,
  ).toBeLessThanOrEqual(metrics.bodyClientWidth);
}

test("utloggad användare möts av landningssidan i stället för en fiktiv grupp", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Hitta nästa ställe – och minns rundorna tillsammans." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Fortsätt med Google" })).toBeVisible();
  await expect(page.getByLabel("Inbjudningslänk eller kod")).toBeVisible();
  await expect(page.getByText("Exempelgrupp", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Öppna exempelgruppen/ })).toBeVisible();
  await expect(page.getByText("Fredagsgänget", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/skrivskydd/i)).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Landningssidan på 360 px");
});

test("Fredagsgänget är interaktivt och sparar bara i den aktuella fliken", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "matrundan.state.v1",
      JSON.stringify({ group: { name: "Gammal lokal demo" } }),
    );
    window.sessionStorage.setItem(
      "matrundan.exampleState.v1",
      JSON.stringify({ group: { name: "Gammal exempelgrupp" } }),
    );
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/exempel");

  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await expect(page.getByText(/ändringar sparas bara tillfälligt i den här fliken/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Gröna Terrassen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrera besök" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lägg till ställe" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Slumpa förslag" })).toBeVisible();
  await expect(page.getByText("Gammal lokal demo")).toHaveCount(0);
  await expect(page.getByText("Gammal exempelgrupp")).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Exempelgruppen på 360 px");

  await page.goto("/matstallen/p8");
  await page.getByRole("button", { name: "Markera som favorit", exact: true }).click();
  await expect(page.getByRole("button", { name: "Ta bort favorit", exact: true })).toBeVisible();

  const storage = await page.evaluate(() => ({
    current: window.sessionStorage.getItem("matrundan.exampleState.v4"),
    legacy: window.sessionStorage.getItem("matrundan.exampleState.v1"),
    sandbox: window.localStorage.getItem("matrundan.state.v1"),
  }));
  expect(storage.current).toContain('"placeId":"p8"');
  expect(storage.legacy).toContain("Gammal exempelgrupp");
  expect(storage.sandbox).toContain("Gammal lokal demo");

  await page.reload();
  await expect(page.getByRole("button", { name: "Ta bort favorit", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Hem" }).click();
  await page.getByRole("button", { name: "Återställ" }).click();
  await expect(page.getByText("Exempelgruppen är återställd.", { exact: true })).toBeVisible();
  await page.goto("/matstallen/p8");
  await expect(
    page.getByRole("button", { name: "Markera som favorit", exact: true }),
  ).toBeVisible();
});

test("exempelgruppen använder samma #307-logik som registreringsflödet", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();

  // Snabbt & enkelt betygsätts utan Atmosfär; ⓘ förklarar typen (#577).
  await page.goto("/matstallen/p8");
  await page.getByRole("button", { name: "Registrera besök" }).click();
  let dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await continueToReview(dialog);
  await expect(dialog.getByText("Snabbt & enkelt", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: "Atmosfär" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Vad betyder Snabbt & enkelt?" }).click();
  await expect(dialog.getByText(/När ni vill äta enkelt och smidigt/)).toBeVisible();
  await expectNoHorizontalOverflow(page, "Snabbt & enkelt i exempelgruppen");

  // Hämtmat betygsätts på smak, service och prisvärdhet.
  await page.goto("/matstallen/p7");
  await page.getByRole("button", { name: "Registrera besök" }).click();
  dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await dialog.getByRole("switch", { name: "Markera besöket som Hämtmat" }).click();
  await continueToReview(dialog);
  await expect(dialog.getByRole("radiogroup", { name: "Atmosfär" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Vad betyder hämtmat?" }).click();
  await expect(dialog.getByText("Betygsätts på smak, service och prisvärdhet.")).toBeVisible();
  await expectNoHorizontalOverflow(page, "Hämtmat i exempelgruppen");

  // Ett ställe utan typ: klassificeringen är ett hårt stopp före betyget.
  await page.goto("/matstallen/p10");
  await page.getByRole("button", { name: "Registrera besök" }).click();
  dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await dialog.getByRole("button", { name: "Fortsätt", exact: true }).click();
  await expect(dialog.getByRole("group", { name: "Typ av upplevelse" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "Oklassificerat ställe i exempelgruppen");
  const saveType = dialog.getByRole("button", { name: "Spara och fortsätt" });
  await expect(saveType).toBeDisabled();
  await dialog.getByRole("button", { name: "Avslappnat" }).click();
  await saveType.click();
  await expect(dialog.getByRole("heading", { name: "Hur var det?" })).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: "Atmosfär" })).toBeVisible();
  await saveVisitButton(dialog).click();
  await expectVisitReceipt(dialog);
  await expect(dialog.getByText("Avslappnat", { exact: true })).toBeVisible();
  await finishVisitReceipt(dialog);
  await expect(page.getByRole("button", { name: "Registrera besök igen" })).toBeVisible();
});

test("exempelgruppens centrala scenarier går att nå utan privat dataläckage", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();

  await page.goto("/matstallen/p2");
  await expect(page.getByRole("heading", { name: "Kardemummaköket" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Besök (2)" })).toBeVisible();
  await page
    .locator("article")
    .filter({ has: page.getByRole("link", { name: /Öppna besöket/ }) })
    // Besöksbilden, inte deltagarnas avatarer.
    .filter({ has: page.locator("img.rounded-xl") })
    .getByRole("link", { name: /Öppna besöket/ })
    .click();
  const photoGallery = page.getByRole("region", { name: "Bilder från besöket" });
  await expect(photoGallery).toBeVisible();
  await expect(photoGallery.getByText("1 av 2", { exact: true })).toBeInViewport();
  await expect(photoGallery.getByRole("group", { name: "Din bild" })).toBeInViewport();

  await photoGallery.getByRole("button", { name: "Öppna bild 1 av 2: din bild" }).click();
  const photoViewer = page.getByRole("dialog", { name: "Bilder från besöket" });
  await expect(photoViewer).toBeVisible();
  await photoViewer.getByRole("button", { name: "Fler alternativ för din bild" }).click();
  await expect(page.getByRole("menuitem", { name: "Ta bort din bild" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await photoViewer.getByRole("button", { name: "Nästa bild" }).click();
  await expect(photoViewer.getByAltText("Bild från Robin")).toBeInViewport();
  await expect(
    photoViewer.getByRole("button", { name: "Fler bildalternativ för Robin" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(photoViewer).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Flerbildsgalleri i exempelbesöket");

  await page.goto("/matstallen/p3?visit=v2");
  await expect(page.getByText("Aya", { exact: true })).toBeVisible();
  await expect(page.getByText("Gäst", { exact: true })).toBeVisible();
  await expect(page.getByText(/Gäster hör bara till besöket/)).toHaveCount(0);

  await page.goto("/matstallen/p6?visit=v3");
  await expect(page.getByText("Lina", { exact: true })).toBeVisible();
  await expect(page.getByText("Tidigare medlem", { exact: true })).toBeVisible();

  await page.goto("/matstallen/p9?visit=v9");
  await expect(page.getByText("Delat besök", { exact: true })).toBeVisible();
  const outsiders = page.getByTitle("Personer utanför den här gruppen visas anonymt.");
  await expect(outsiders.getByText("+2", { exact: true })).toBeVisible();
  await expect(outsiders.getByText("utanför gruppen", { exact: true })).toBeVisible();
  await expect(page.getByText("Aya", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Lina", { exact: true })).toHaveCount(0);

  await page.goto("/matstallen/p4");
  await expect(page.getByRole("heading", { name: "Brödverket 47" })).toBeVisible();
  await expect(
    page.getByText("Inte längre i gruppens lista", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Besök (1)" })).toBeVisible();

  await page.goto("/matstallen/p10");
  await expect(
    page.getByRole("heading", { name: "Det lilla långbordet vid Tegelbackens gröna gård" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: /Öppna Det lilla långbordet vid Tegelbackens gröna gård i Google Maps/,
    }),
  ).toBeVisible();
  await expect(page.getByTestId("place-address")).toContainText(
    "Sankt Eriksgatan 123, gårdshuset längst in till vänster, Stockholm",
  );
  await expectNoHorizontalOverflow(page, "Långt exempelställe på 360 px");
});

test("exempelgruppen kan lämnas via menyn och Matrundan-logotypen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/exempel");

  await page.getByRole("link", { name: "Hem", exact: true }).click();
  await expect(page).toHaveURL(/\/exempel$/);
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Profil och grupp: Fredagsgänget" }).click();
  await page.getByRole("menuitem", { name: "Till startsidan", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { name: "Hitta nästa ställe – och minns rundorna tillsammans." }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.sessionStorage.getItem("matrundan.exampleSession.v1")))
    .toBeNull();
  await expectNoHorizontalOverflow(page, "Landningssidan efter exempelmenyn");

  await page.getByRole("link", { name: /Öppna exempelgruppen/ }).click();
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Matrundan/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { name: "Hitta nästa ställe – och minns rundorna tillsammans." }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.sessionStorage.getItem("matrundan.exampleSession.v1")))
    .toBeNull();
  await expectNoHorizontalOverflow(page, "Landningssidan efter Matrundan-logotypen");
});

test("den interna demosandboxen är fortsatt skrivbar och separat", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/?demo=1");

  await expect(page.getByRole("button", { name: "Lägg till ställe" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrera besök" })).toBeVisible();
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Intern demosandbox på 360 px");

  await page.getByRole("link", { name: "Matställen", exact: true }).click();
  await expect(page.getByRole("button", { name: "Lägg till ställe", exact: true })).toBeVisible();
});

test("#363 exempelgruppen använder samma permanenta hjälp och robust rundtur", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();

  async function openProductHelp() {
    await page.getByRole("button", { name: "Profil och grupp: Fredagsgänget" }).click();
    await expect(page.getByRole("menuitem", { name: "Så funkar Matrundan" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Om Matrundan" })).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Så funkar Matrundan" }).click();

    const help = page.getByRole("dialog", { name: "Så funkar Matrundan" });
    await expect(help).toBeVisible();
    await expect(
      help.getByText("Olika grupper för olika sammanhang", { exact: true }),
    ).toBeVisible();
    await expect(
      help.getByText(/Varje grupp har sin egen samling, sina egna planer och sin egen historik/),
    ).toBeVisible();
    await expect(help.getByText(/När någon eller några i gruppen har varit där/)).toBeVisible();
    await expect(help.getByRole("button", { name: "Om Matrundan" })).toBeVisible();
    return help;
  }

  let help = await openProductHelp();
  await help.getByRole("button", { name: "Visa rundtur" }).click();

  const tour = page.locator("[data-product-tour]");
  await expect(page).toHaveURL(/\/matstallen$/);
  await expect(tour.getByText("1 av 4", { exact: true })).toBeVisible();
  await expect(tour.getByRole("heading", { name: "Välkommen till Matrundan" })).toBeVisible();
  await expect(tour.getByText("Du är just nu i Fredagsgänget.", { exact: true })).toBeVisible();
  const initialTourHistoryLength = await page.evaluate(() => window.history.length);

  await tour.getByRole("button", { name: "Nästa" }).click();
  await expect(page).toHaveURL(/\/matstallen$/);
  await expect(tour.getByText("2 av 4", { exact: true })).toBeVisible();
  await expect(tour.getByText(/När någon eller några i gruppen har varit där/)).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.history.length))
    .toBe(initialTourHistoryLength);

  await tour.getByRole("button", { name: "Nästa" }).click();
  await expect(page).toHaveURL(/\/exempel$/);
  await expect(tour.getByText("3 av 4", { exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.history.length))
    .toBe(initialTourHistoryLength);

  await page.getByRole("link", { name: "Gruppen", exact: true }).click();
  await expect(page).toHaveURL(/\/gruppen$/);
  await expect(tour.getByText("4 av 4", { exact: true })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/exempel$/);
  await expect(tour.getByText("3 av 4", { exact: true })).toBeVisible();

  await tour.getByRole("button", { name: "Hoppa över" }).click();
  await expect(tour).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("innehall");

  help = await openProductHelp();
  await help.getByRole("button", { name: "Visa rundtur" }).click();
  const replayHistoryLength = await page.evaluate(() => window.history.length);

  await tour.getByRole("button", { name: "Nästa" }).click();
  await tour.getByRole("button", { name: "Nästa" }).click();
  await tour.getByRole("button", { name: "Nästa" }).click();
  await expect(tour.getByText("4 av 4", { exact: true })).toBeVisible();
  await tour.getByRole("button", { name: "Nu kör vi" }).click();

  await expect(page).toHaveURL(/\/exempel$/);
  await expect(tour).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("innehall");
  await expect.poll(() => page.evaluate(() => window.history.length)).toBe(replayHistoryLength);
});
