import { defineConfig, devices } from "@playwright/test";

import { workChromiumLaunchOptions } from "./scripts/work-browser-config";

const inheritedEnvironment = Object.fromEntries(
  Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
);

const e2eSupabaseUrl = process.env.VITE_SUPABASE_URL ?? "http://127.0.0.1:54321";
const e2eSupabasePublishableKey =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_matrundan_e2e";
const chromiumLaunchOptions = workChromiumLaunchOptions();
// 1 keeps agent-only checks sharp enough and cheap to read; use 2 for images
// meant for people, such as the GitHub artifact or a chat handoff.
const reviewScale = process.env.VISUAL_REVIEW_SCALE === "2" ? 2 : 1;
const mobileEmulation = {
  browserName: "chromium" as const,
  userAgent: devices["Pixel 7"].userAgent,
  isMobile: true,
  hasTouch: true,
};

export default defineConfig({
  testDir: "./tests/visual-review",
  timeout: 45_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: chromiumLaunchOptions ? 1 : undefined,
  retries: 0,
  reporter: "line",
  outputDir: "visual-review/test-results",
  use: {
    baseURL: "http://127.0.0.1:4173",
    screenshot: "off",
    trace: "off",
  },
  webServer: {
    command: "bun run dev -- --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      ...inheritedEnvironment,
      VITE_SUPABASE_URL: e2eSupabaseUrl,
      VITE_SUPABASE_PUBLISHABLE_KEY: e2eSupabasePublishableKey,
    },
  },
  projects: [
    {
      // Reference phone for review: the 390–412 px class of current iPhone and
      // Android models. Chromium with an Android UA keeps engine and UA honest.
      name: "phone",
      use: {
        ...mobileEmulation,
        viewport: { width: 393, height: 852 },
        deviceScaleFactor: reviewScale,
        launchOptions: chromiumLaunchOptions,
      },
    },
    {
      // Lower bound for narrow Android phones; the 360 px overflow rule stays.
      name: "narrow-360",
      use: {
        ...mobileEmulation,
        viewport: { width: 360, height: 800 },
        deviceScaleFactor: reviewScale,
        launchOptions: chromiumLaunchOptions,
      },
    },
    {
      name: "desktop-1280",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 900 },
        deviceScaleFactor: reviewScale,
        launchOptions: chromiumLaunchOptions,
      },
    },
  ],
});
