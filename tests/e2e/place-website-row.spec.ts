import { expect, test } from "@playwright/test";

// Webbplatsraden bredvid öppettiderna: länken och redigeringspennan har var sin
// tryckyta, och ingen symbol hamnar i den andras (PR #560).
for (const [width, height] of [
  [360, 800],
  [412, 915],
  [1280, 900],
] as const) {
  test(`webbplatslänk och penna krockar inte vid ${width} px`, async ({ page, context }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/exempel");
    await page.getByRole("link", { name: "Matställen" }).first().click();
    await page.getByRole("link", { name: "Gröna Terrassen", exact: true }).first().click();
    await expect(page).toHaveURL(/\/matstallen\/p5/);

    const row = page.getByTestId("place-practical-links");
    const link = row.getByRole("link", { name: /Öppna webbplatsen/ });
    const pen = row.getByRole("button", { name: "Ändra webbplats" });
    await expect(link).toBeVisible();
    await expect(pen).toBeVisible();
    await expect(row.getByLabel(/^Öppettider:/)).toBeVisible();

    // Webbplatsens och adressens symboler och texter står i samma vänsterkant.
    const mapsLink = page.getByRole("link", { name: /i Google Maps$/ }).first();
    const leftOf = (locator: typeof link, selector: string) =>
      locator.evaluate(
        (element, query) => element.querySelector(query)!.getBoundingClientRect().left,
        selector,
      );
    expect(Math.abs((await leftOf(link, "svg")) - (await leftOf(mapsLink, "svg")))).toBeLessThan(
      0.5,
    );
    expect(Math.abs((await leftOf(link, "span")) - (await leftOf(mapsLink, "span")))).toBeLessThan(
      0.5,
    );

    const linkBox = (await link.boundingBox())!;
    const penBox = (await pen.boundingBox())!;
    expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(penBox.x + 0.5);
    expect(penBox.width).toBeGreaterThanOrEqual(44);
    expect(penBox.height).toBeGreaterThanOrEqual(44);
    // Varje symbol ligger inom sin egen tryckyta, och länktexten klipps inte.
    const outside = await row.evaluate(
      (element) =>
        Array.from(element.querySelectorAll("a svg, button svg")).filter((icon) => {
          const owner = icon.closest("a,button")!.getBoundingClientRect();
          const box = icon.getBoundingClientRect();
          return box.left < owner.left - 0.5 || box.right > owner.right + 0.5;
        }).length,
    );
    expect(outside).toBe(0);
    expect(await link.evaluate((anchor) => anchor.scrollWidth <= anchor.clientWidth + 0.5)).toBe(
      true,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `Ställesvy ${width} px ska inte flöda över i sidled`,
    ).toBe(true);

    // Länken öppnar webbplatsen i en ny flik; pennan öppnar formuläret med fokus.
    const href = await link.getAttribute("href");
    expect(href).toMatch(/^https?:\/\//);
    await context.route(href!, (route) => route.fulfill({ status: 200, body: "ok" }));
    const [popup] = await Promise.all([page.waitForEvent("popup"), link.click()]);
    expect(popup.url()).toBe(href);
    await popup.close();
    await pen.click();
    const dialog = page.getByRole("dialog", { name: "Ändra webbplats" });
    await expect(dialog.getByLabel("Webbplats")).toBeFocused();
  });
}
