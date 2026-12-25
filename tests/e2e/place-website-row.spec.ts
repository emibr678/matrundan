import { expect, test } from "@playwright/test";

// Raden med karta, webbplats, dagens tid och penna: varje del har sin egen
// tryckyta, och ingen symbol hamnar i den andras (PR #560, Issue #590).
for (const [width, height] of [
  [360, 800],
  [412, 915],
  [1280, 900],
] as const) {
  test(`karta, webbplats, tid och penna krockar inte vid ${width} px`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/exempel");
    await page.getByRole("link", { name: "Matställen" }).first().click();
    await page.getByRole("link", { name: "Gröna Terrassen", exact: true }).first().click();
    await expect(page).toHaveURL(/\/matstallen\/p5/);

    const row = page.getByTestId("place-practical-links");
    const link = row.getByRole("link", { name: /Öppna webbplatsen/ });
    const pen = row.getByRole("button", { name: "Ändra webbplats och öppettider" });
    await expect(link).toBeVisible();
    await expect(pen).toBeVisible();
    await expect(row.getByLabel(/^Öppettider:/)).toBeVisible();

    // Alla delar ligger på samma rad och är minst 44 px höga.
    const mapsLink = row.getByRole("link", { name: /i Google Maps$/ });
    const hours = row.getByRole("button", { name: /^Öppettider:/ });
    const boxes = await Promise.all(
      [mapsLink, link, hours, pen].map(async (part) => (await part.boundingBox())!),
    );
    boxes.forEach((box, index) => {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(box.y - boxes[0].y)).toBeLessThanOrEqual(1);
      if (index > 0) {
        const previous = boxes[index - 1];
        expect(previous.x + previous.width).toBeLessThanOrEqual(box.x + 0.5);
      }
    });

    expect(boxes[3].width).toBeGreaterThanOrEqual(44);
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

    // Länken öppnar webbplatsen i en ny flik; pennan öppnar rutan för båda uppgifterna.
    const href = await link.getAttribute("href");
    expect(href).toMatch(/^https?:\/\//);
    await context.route(href!, (route) => route.fulfill({ status: 200, body: "ok" }));
    const [popup] = await Promise.all([page.waitForEvent("popup"), link.click()]);
    expect(popup.url()).toBe(href);
    await popup.close();
    await pen.click();
    const dialog = page.getByRole("dialog", { name: "Webbplats och öppettider" });
    await expect(dialog.getByLabel("Webbplats")).toHaveValue(href!);
  });
}
