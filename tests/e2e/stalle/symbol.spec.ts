import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

import { resetDemoStateBeforeNavigation } from "../helpers/demo-state";

test("gruppen kan välja och återställa matställets symbol från detaljsidan", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await resetDemoStateBeforeNavigation(page);
  await page.goto("/matstallen/p1?demo=1");

  const symbolButton = page.getByRole("button", {
    name: "Ändra symbol för Lilla Myntans Matrum",
  });
  await expect(symbolButton).toBeVisible();
  const mark = symbolButton.locator('[data-slot="place-identity-mark"]');
  // Nordiskt kök visas som husmanskost.
  await expect(mark).toHaveAttribute("data-motif", "husman");

  await symbolButton.click();
  let dialog = page.getByRole("dialog", { name: "Välj symbol" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Automatisk", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page, "Symbolväljaren");

  await dialog.getByRole("button", { name: "Thailändskt" }).click();
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(mark).toHaveAttribute("data-motif", "thai");

  let storedOverride = await page.evaluate(() => {
    const raw = window.localStorage.getItem("matrundan.state.v1");
    if (!raw) return undefined;
    const state = JSON.parse(raw) as {
      places?: Array<{ id: string; symbolOverride?: string | null }>;
    };
    return state.places?.find((place) => place.id === "p1")?.symbolOverride;
  });
  expect(storedOverride).toBe("thai");

  await symbolButton.click();
  dialog = page.getByRole("dialog", { name: "Välj symbol" });
  // Valet ligger långt ned i listan och ska synas direkt.
  await expect(dialog.getByRole("button", { name: "Thailändskt" })).toBeInViewport({ ratio: 1 });
  await dialog.getByRole("button", { name: /Automatisk/ }).click();
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(mark).toHaveAttribute("data-motif", "husman");

  storedOverride = await page.evaluate(() => {
    const raw = window.localStorage.getItem("matrundan.state.v1");
    if (!raw) return undefined;
    const state = JSON.parse(raw) as {
      places?: Array<{ id: string; symbolOverride?: string | null }>;
    };
    return state.places?.find((place) => place.id === "p1")?.symbolOverride;
  });
  expect(storedOverride).toBeNull();
});
