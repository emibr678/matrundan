import type { Page, TestInfo } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

// Full-page captures draw fixed UI (bottom navigation, toasts) at the original
// viewport's position in the middle of a tall image, and image models shrink
// tall images until small text is hard to read. Review images are therefore
// screen-sized: the first screen keeps the plain name and longer pages add a
// short scroll sequence (`<name>__2.png`, ...), each as a real screen shows it.
const MAX_SCREENS = 5;
// Keep about a fifth of the previous screen so context and content hidden
// behind fixed bottom navigation reappear on the next screen.
const SCROLL_STEP_RATIO = 0.8;

export type CaptureOptions = {
  /** Also write `<name>__helsida.png`, for overview only. */
  fullPage?: boolean;
  /** Override the default number of screens; 1 captures only the current one. */
  maxScreens?: number;
};

export function reviewOutputDirectory(testInfo: TestInfo) {
  return path.join("visual-review", testInfo.project.name);
}

export async function captureScreens(
  page: Page,
  testInfo: TestInfo,
  name: string,
  options: CaptureOptions = {},
) {
  const outputDirectory = reviewOutputDirectory(testInfo);
  await mkdir(outputDirectory, { recursive: true });

  const maxScreens = Math.max(1, options.maxScreens ?? MAX_SCREENS);
  const initialScrollY = await page.evaluate(() => window.scrollY);
  const files: string[] = [];

  for (let screen = 1; screen <= maxScreens; screen += 1) {
    const file = path.join(
      outputDirectory,
      screen === 1 ? `${name}.png` : `${name}__${screen}.png`,
    );
    await page.screenshot({ path: file });
    files.push(file);
    if (screen === maxScreens) break;

    // Stops when the document cannot scroll further, also when an open dialog
    // locks body scrolling.
    const moved = await page.evaluate((ratio) => {
      const before = window.scrollY;
      window.scrollTo({
        top: before + Math.round(window.innerHeight * ratio),
        behavior: "instant",
      });
      return window.scrollY > before;
    }, SCROLL_STEP_RATIO);
    if (!moved) break;
    await settleFrame(page);
  }

  // Callers often keep interacting after a capture, so restore their position.
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), initialScrollY);
  await settleFrame(page);

  if (options.fullPage || process.env.VISUAL_REVIEW_FULL_PAGE === "1") {
    const file = path.join(outputDirectory, `${name}__helsida.png`);
    await page.screenshot({ path: file, fullPage: true });
    files.push(file);
  }

  return files;
}

async function settleFrame(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}
