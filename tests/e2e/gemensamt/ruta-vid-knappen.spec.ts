import { type Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

import { openExample } from "../helpers/example-group";

/**
 * Filter och dagsvar på bred skärm (Issue #578, B2/L10).
 *
 * Från 1 024 px öppnas valen i en ruta vid knappen utan dämpning, så att
 * listan bakom syns medan urvalet ändras. Under den bredden är det ett
 * bottenark, som provas i Matställen- och Hem-testerna.
 */

const filterButton = (page: Page) =>
  page.getByRole("button", { name: "Öppna filter och sortering" });

async function expectInViewport(page: Page, name: string | RegExp) {
  const box = await page.getByRole("dialog").getByRole("button", { name }).boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  expect(box, `${name} ska synas`).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(height);
}

test("Issue #578: Filter står vid knappen på bred skärm och filtrerar listan direkt", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openExample(page, "/matstallen");
  // Snabbmat syns i listan bakom rutan tills urvalet ändras.
  const nonCafe = page.getByText("Smakhallen", { exact: true });
  await expect(nonCafe).toBeVisible();

  // Medan rutan är öppen är resten av sidan dold för hjälpmedel.
  const buttonBox = await filterButton(page).boundingBox();
  await filterButton(page).click();
  const panel = page.getByRole("dialog", { name: "Filter & sortering" });
  await expect(panel).toBeVisible();
  await expect(page.locator("[data-layer-dim]")).toHaveCount(0);

  const panelBox = await panel.boundingBox();
  // Rutan hör till knappen: den slutar i höjd med knappens högra kant.
  expect(Math.abs(panelBox!.x + panelBox!.width - (buttonBox!.x + buttonBox!.width))).toBeLessThan(
    2,
  );
  expect(panelBox!.width).toBeLessThan(500);

  const show = panel.getByRole("button", { name: /^Visa \d+/ });
  const all = await show.innerText();
  await panel.getByRole("button", { name: "Café", exact: true }).click();
  await expect(nonCafe).toHaveCount(0);
  await expect(show).not.toHaveText(all);

  await panel.getByRole("button", { name: "Rensa" }).click();
  await expect(nonCafe).toBeVisible();
  await expect(show).toHaveText(all);

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(filterButton(page)).toBeFocused();
  await expectNoHorizontalOverflow(page);
});

test("Issue #578: Rensa och Visa N syns i rutan även vid låg höjd", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 440 });
  await openExample(page, "/matstallen");
  await filterButton(page).click();
  await expect(page.getByRole("dialog", { name: "Filter & sortering" })).toBeVisible();
  await expectInViewport(page, "Rensa");
  await expectInViewport(page, /^Visa \d+/);
});

test("Issue #578: dagsvaren och dagvalet står vid dagraden på bred skärm", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/exempel");
  const dayRow = page.getByRole("button", { name: /Öppna dagsvaren för/ });
  await dayRow.click();

  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("button", { name: "Jag kan", exact: true })).toBeVisible();
  await expect(page.locator("[data-layer-dim]")).toHaveCount(0);

  await panel.getByRole("button", { name: "Ändra dag" }).click();
  await expect(panel.getByLabel("Dag")).toBeFocused();
  await expect(page.locator('[role="dialog"]')).toHaveCount(1);
  await expectInViewport(page, "Avbryt");

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(dayRow).toBeFocused();
});
