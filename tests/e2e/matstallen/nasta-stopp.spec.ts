import { type Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

import {
  chooseVisitMeal,
  continueToReview,
  finishVisitReceipt,
  saveVisitButton,
} from "../helpers/visit-registration";

function futureDate(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function pastDate(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

async function resetDemo(page: Page) {
  await page.goto("/exempel");
  await page.evaluate(() => {
    window.localStorage.removeItem("matrundan.state.v1");
    window.sessionStorage.removeItem("matrundan.exampleState.v4");
    window.sessionStorage.setItem("matrundan.exampleSession.v1", "1");
    window.localStorage.removeItem("matrundan.nextStop.v2.g1");
    window.localStorage.removeItem("matrundan.nextStop.v2.responses.g1");
    window.sessionStorage.removeItem("matrundan.nextStop.v2.example-stockholm");
    window.sessionStorage.removeItem("matrundan.nextStop.v2.responses.example-stockholm");
    window.sessionStorage.removeItem("matrundan.nextStop.v2.reveal");
    window.localStorage.removeItem("matrundan.nextStopDate.v1.g1");
  });
  await page.reload();
  await expect(page.locator('[data-next-stop-proposal="selected"]')).toBeVisible();
}

function dayRow(page: Page) {
  return page.getByRole("button", { name: /Öppna dagsvaren för/ });
}

async function ensureDay(page: Page, days = 7) {
  if (
    await dayRow(page)
      .isVisible()
      .catch(() => false)
  )
    return;
  await page.getByRole("button", { name: /Välj dag/ }).click();
  const dialog = page.getByRole("dialog", { name: "Välj dag" });
  await dialog.getByLabel("Dag").fill(futureDate(days));
  await dialog.getByRole("button", { name: "Välj dag" }).click();
  await expect(dayRow(page)).toBeVisible();
}

async function registerScorelessVisit(
  page: Page,
  buttonName: RegExp | string,
  options: { fromNextStop?: boolean } = {},
) {
  if (options.fromNextStop) {
    await page.getByRole("button", { name: "Fler val för nästa ställe" }).click();
    await page.getByRole("menuitem", { name: buttonName }).click();
  } else {
    await page.getByRole("button", { name: buttonName }).first().click();
  }
  const dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await expect(dialog).toBeVisible();
  if (options.fromNextStop) {
    // Inget förifylls från Nästa ställe (#577 beslut 5); bara ställets rad säger var det kom ifrån.
    await expect(dialog.getByText(/^Nästa ställe i /)).toBeVisible();
    await expect(
      dialog.getByRole("group", { name: "Dag" }).getByRole("button", { name: "I dag" }),
    ).toHaveAttribute("aria-pressed", "true");
  }
  await chooseVisitMeal(dialog, "Ett glas");
  await continueToReview(dialog);
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await saveVisitButton(dialog).click();
  await finishVisitReceipt(dialog);
}

test("exempelgruppen visar ett nästa ställe och två förslag", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);

  const selected = page.locator('[data-next-stop-proposal="selected"]');
  await expect(selected.getByText("Nästa ställe", { exact: true })).toHaveClass("sr-only");
  await expect(selected.getByRole("heading", { name: "Gröna Terrassen" })).toBeVisible();
  await expect(page.getByText("2 förslag", { exact: true })).toBeVisible();
  await expect(
    page.locator('[data-next-stop-proposal="alternative"][data-next-stop-place-id="p1"]'),
  ).toContainText("Ska vi dela på några smårätter");
  await expect(
    page.locator('[data-next-stop-proposal="alternative"][data-next-stop-place-id="p3"]'),
  ).toContainText("Efter Rundans Bistro");
  await expect(page.getByTestId("next-stop-carousel-position")).toHaveText("1 av 3");
  await expect(page.getByText(/Jag vill hit|Flest vill hit/)).toHaveCount(0);

  const labels = await page
    .getByLabel("Välj mellan nästa ställe och förslag")
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")));
  expect(labels).toEqual([
    "Visa nästa ställe: Gröna Terrassen",
    "Visa förslag: Rundans Bistro",
    "Visa förslag: Tacoateljén",
  ]);
  await expectNoHorizontalOverflow(page);
});

test("ett nytt förslag läggs sist men visas direkt som återkoppling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);

  await page.goto("/matstallen/p2");
  await page.getByRole("button", { name: "Föreslå som nästa ställe" }).click();
  await expect(page.getByTestId("place-planning-status")).toHaveText("Förslag");
  await page.goto("/exempel");

  const alternative = page.locator(
    '[data-next-stop-proposal="alternative"][data-next-stop-place-id="p2"]',
  );
  await expect(alternative).toBeVisible();
  await expect(alternative.getByText("Förslag", { exact: true })).toBeVisible();
  await expect(alternative.getByRole("button", { name: "Gör till nästa ställe" })).toBeVisible();
  await expect(alternative.getByRole("link", { name: "Öppna Kardemummaköket" })).toBeVisible();
  await expect(alternative.getByText(/Jag vill hit|Flest vill hit|Till stället/)).toHaveCount(0);
  await expect(page.getByText("3 förslag", { exact: true })).toBeVisible();
  await expect(page.getByTestId("next-stop-carousel-position")).toHaveText("4 av 4");

  const labels = await page
    .getByLabel("Välj mellan nästa ställe och förslag")
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")));
  expect(labels).toEqual([
    "Visa nästa ställe: Gröna Terrassen",
    "Visa förslag: Rundans Bistro",
    "Visa förslag: Tacoateljén",
    "Visa förslag: Kardemummaköket",
  ]);
  await expectNoHorizontalOverflow(page);
});

test("karusellen glider med horisontell scroll-snap och tydliga overlay-pilar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);

  const viewport = page.getByTestId("next-stop-carousel-viewport");
  await expect(viewport).toHaveCSS("scroll-snap-type", /x/);
  await expect(page.getByRole("button", { name: /Nästa ställe:/ })).toBeVisible();

  await page.getByRole("button", { name: /Nästa ställe:/ }).click();
  await expect(page.getByTestId("next-stop-carousel-position")).toHaveText("2 av 3");
  await expect(
    page.locator('[data-next-stop-proposal="alternative"][data-next-stop-place-id="p1"]'),
  ).toBeVisible();
  await expect
    .poll(() =>
      viewport.evaluate((element) =>
        element.clientWidth ? element.scrollLeft / element.clientWidth : 0,
      ),
    )
    .toBeGreaterThan(0.9);

  await page.getByRole("button", { name: /Föregående ställe:/ }).click();
  await expect(page.getByTestId("next-stop-carousel-position")).toHaveText("1 av 3");
  await expect.poll(() => viewport.evaluate((element) => element.scrollLeft)).toBeLessThan(10);
  await expectNoHorizontalOverflow(page);
});

test("Gör till nästa ställe flyttar fram stället men behåller resten av kön och dagen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);
  await ensureDay(page);
  const beforeDay = await dayRow(page).getAttribute("aria-label");

  await page.getByRole("button", { name: "Visa förslag: Tacoateljén" }).click();
  const alternative = page
    .locator('[data-next-stop-proposal="alternative"]')
    .filter({ has: page.getByRole("heading", { name: "Tacoateljén", exact: true }) });
  await alternative.getByRole("button", { name: "Gör till nästa ställe" }).click();

  const switchDialog = page.getByRole("alertdialog", {
    name: "Göra Tacoateljén till nästa ställe?",
  });
  await expect(switchDialog).toContainText("Gröna Terrassen ligger kvar bland förslagen.");
  await expect(switchDialog).toContainText("gruppens svar följer med");
  await switchDialog.getByRole("button", { name: "Gör till nästa ställe" }).click();

  const selected = page.locator('[data-next-stop-proposal="selected"]');
  await expect(selected.getByRole("heading", { name: "Tacoateljén" })).toBeVisible();
  await expect(page.getByTestId("next-stop-carousel-position")).toHaveText("1 av 3");
  await expect(dayRow(page)).toHaveAttribute("aria-label", beforeDay ?? "");

  const labels = await page
    .getByLabel("Välj mellan nästa ställe och förslag")
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")));
  expect(labels).toEqual([
    "Visa nästa ställe: Tacoateljén",
    "Visa förslag: Gröna Terrassen",
    "Visa förslag: Rundans Bistro",
  ]);
  await expectNoHorizontalOverflow(page);
});

test("Registrera besök från Nästa ställe avancerar kön och nollställer gammal dag", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);
  await expect(dayRow(page)).toBeVisible();

  await registerScorelessVisit(page, "Registrera besök", { fromNextStop: true });

  const selected = page.locator('[data-next-stop-proposal="selected"]');
  await expect(selected.getByRole("heading", { name: "Rundans Bistro" })).toBeVisible();
  await expect(page.getByText("1 förslag", { exact: true })).toBeVisible();
  await expect(page.getByTestId("next-stop-carousel-position")).toHaveText("1 av 2");
  await expect(dayRow(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Välj dag" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("ett spontant besök på ett föreslaget ställe påverkar inte kön", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);

  await page.goto("/matstallen/p1");
  await registerScorelessVisit(page, /Registrera besök/);
  await page.goto("/exempel");

  const selected = page.locator('[data-next-stop-proposal="selected"]');
  await expect(selected.getByRole("heading", { name: "Gröna Terrassen" })).toBeVisible();
  await expect(page.getByText("2 förslag", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Visa förslag: Rundans Bistro" }).click();
  await expect(
    page.locator('[data-next-stop-proposal="alternative"][data-next-stop-place-id="p1"]'),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("svara direkt på Hem och ändra svaret i dagsraden", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);
  await expect(page.getByRole("button", { name: "Registrera besök", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Jag kan inte" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const own = page.getByRole("button", { name: "Du kan inte. Ändra ditt svar" });
  await expect(own).toBeVisible();
  await expect(dayRow(page)).toBeFocused();
  await expect(dayRow(page)).toContainText("2 kan inte");
  await expect(page.getByRole("button", { name: "Registrera besök", exact: true })).toBeVisible();
  await own.click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Jag kan", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Jag kan", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Du kan. Ändra ditt svar" })).toBeFocused();
  await expect(dayRow(page)).toContainText("2 kan · 1 kan inte");
  await expectNoHorizontalOverflow(page);
});

test("dagen använder bara Jag kan och Jag kan inte i en bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);
  await ensureDay(page);

  await dayRow(page).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Kan du den dagen?", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Jag kan", exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Jag kan inte" })).toBeVisible();
  await expect(sheet.getByText(/Osäker/i)).toHaveCount(0);
  await expect(sheet.getByText(/18:30|19:15/)).toHaveCount(0);

  const canButton = sheet.getByRole("button", { name: "Jag kan", exact: true });
  if ((await canButton.getAttribute("aria-pressed")) !== "true") await canButton.click();
  await expect(canButton).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByText(/Kan:/)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("ändra dag visar vad som händer med svaren och låter gruppen svara på nytt", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);
  await ensureDay(page);

  await dayRow(page).click();
  const panel = page.getByRole("dialog");
  const canButton = panel.getByRole("button", { name: "Jag kan", exact: true });
  if ((await canButton.getAttribute("aria-pressed")) !== "true") await canButton.click();
  await expect(canButton).toHaveAttribute("aria-pressed", "true");

  // Dagvalet öppnas i samma yta och säger vad ett byte gör med svaren.
  await panel.getByRole("button", { name: "Ändra dag" }).click();
  await expect(panel.getByRole("heading", { name: "Ändra dag" })).toBeVisible();
  const save = panel.getByRole("button", { name: "Ändra dag" });
  await expect(save).toBeDisabled();
  await expect(panel).toContainText(/har svarat på .*Byter du dag tas svaren bort/);
  await panel.getByLabel("Dag").fill(futureDate(14));
  await expect(save).toBeEnabled();

  // Avbryt går tillbaka till svaren utan att något ändras.
  await panel.getByRole("button", { name: "Avbryt" }).click();
  await expect(canButton).toHaveAttribute("aria-pressed", "true");

  await panel.getByRole("button", { name: "Ändra dag" }).click();
  await panel.getByLabel("Dag").fill(futureDate(14));
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await dayRow(page).click();
  await expect(panel.getByRole("button", { name: "Jag kan", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(panel.getByText("Ingen har svarat än.", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("passerad dag frågar vad som hände utan att återinföra tid", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);

  await page.evaluate((date) => {
    window.sessionStorage.setItem(
      "matrundan.nextStop.v2.example-stockholm",
      JSON.stringify({
        revision: 3,
        plannedDate: date,
        plannedTime: "18:30",
        selectedPlaceId: "p5",
        proposals: [
          {
            id: "demo-past-p5",
            placeId: "p5",
            proposedBy: "m2",
            createdAt: new Date().toISOString(),
            supports: [],
          },
        ],
      }),
    );
  }, pastDate(1));
  await page.reload();

  await expect(page.getByRole("heading", { name: "Blev det av?" })).toBeVisible();
  await expect(page.getByText(/18:30/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ja, registrera besöket" })).toBeVisible();
  await page.getByRole("button", { name: "Nej", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Blev det av?" })).toHaveCount(0);
  await expect(page.locator('[data-next-stop-proposal="selected"]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("förslagsgivaren kan kommentera utan att ändra dagen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemo(page);
  const menu = page.getByRole("button", { name: "Fler val för nästa ställe" });
  const dialog = page.getByRole("dialog");
  const read = page.getByRole("button", { name: "Visa kommentar", exact: true });
  async function choose(name: string) {
    await menu.click();
    await page.getByRole("menuitem", { name, exact: true }).click();
  }
  await choose("Lägg till en kommentar");
  const input = dialog.getByRole("textbox");
  const save = dialog.getByRole("button", { name: "Spara", exact: true });
  await input.fill(" ");
  await expect(save).toBeDisabled();
  await input.fill("a".repeat(281));
  await expect(save).toBeDisabled();
  await input.fill("Vi kan sitta ute!");
  await save.click();
  await expect(read).toBeVisible();
  await expect(dayRow(page)).toBeVisible();
  await choose("Ändra kommentar");
  await expect(input).toHaveValue("Vi kan sitta ute!");
  await input.fill("Ska vi boka ett bord på terrassen?");
  await save.click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await read.click();
  await expect(dialog).toContainText("Ska vi boka ett bord på terrassen?");
  await expectNoHorizontalOverflow(page);
  await dialog.getByRole("button", { name: "Stäng", exact: true }).click();
  await choose("Ta bort kommentar");
  await dialog.getByRole("button", { name: "Ta bort kommentar", exact: true }).click();
  await expect(read).toHaveCount(0);
  await expect(dayRow(page)).toBeVisible();
});
