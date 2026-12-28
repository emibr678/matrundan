import { expect, type Page } from "@playwright/test";

/** Startar exempelgruppen och går sedan till `path` inom den. */
export async function openExample(page: Page, path: string) {
  await page.goto("/exempel");
  await expect(page.getByText(/Exempelgrupp/).first()).toBeVisible();
  await page.goto(path);
}
