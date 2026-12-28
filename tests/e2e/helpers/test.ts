import { expect, test as base, type Locator, type Page } from "@playwright/test";

export { expect };

type OverflowOptions = string | { context?: string; within?: Locator };

/**
 * Sidan får inte kunna scrollas i sidled, varken dokumentet eller body. Med
 * `within` prövas även de element som matchar och har egen scroll, till exempel
 * ett ark.
 * Vid fel listas de element som sticker ut, så att orsaken syns direkt.
 */
export async function expectNoHorizontalOverflow(page: Page, options: OverflowOptions = {}) {
  const { context = "sidan", within } =
    typeof options === "string" ? { context: options, within: undefined } : options;
  const result = await page.evaluate(() => {
    const root = document.documentElement;
    const overflow = Math.max(
      root.scrollWidth - root.clientWidth,
      document.body.scrollWidth - document.body.clientWidth,
    );
    if (overflow <= 0) return { overflow, offenders: [] as string[] };
    const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && (rect.right > root.clientWidth + 1 || rect.left < -1);
      })
      .slice(0, 5)
      .map((element) => {
        const label = element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
        return `${element.tagName.toLowerCase()} "${label.slice(0, 40)}"`;
      });
    return { overflow, offenders };
  });
  expect(
    result.overflow,
    `${context}: horisontell overflow ${result.overflow}px (${result.offenders.join(", ")})`,
  ).toBeLessThanOrEqual(0);

  if (within) {
    const local = await within.evaluateAll((elements) =>
      Math.max(0, ...elements.map((element) => element.scrollWidth - element.clientWidth)),
    );
    expect(local, `${context}: horisontell overflow i elementet`).toBeLessThanOrEqual(0);
  }
}

/**
 * Varje test slutar med en kontroll av horisontell overflow i den vy testet
 * lämnar. Kontroller mitt i ett flöde görs med expectNoHorizontalOverflow.
 */
export const test = base.extend<{ horizontalOverflowGuard: void }>({
  horizontalOverflowGuard: [
    async ({ page }, use, testInfo) => {
      await use();
      if (testInfo.status !== testInfo.expectedStatus || page.isClosed()) return;
      if (!page.url().startsWith("http")) return;
      await expectNoHorizontalOverflow(page, "vyn testet slutar i");
    },
    { auto: true },
  ],
});
