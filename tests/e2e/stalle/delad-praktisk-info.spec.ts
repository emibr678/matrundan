import { type Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";
import type { OpeningHoursSchedule } from "../../../src/lib/matrundan/opening-hours";
import type { GroupPlacePracticalInfoResponse } from "../../../src/lib/matrundan/practical-info";
import {
  groupMember,
  groupState,
  mockLiveBackend,
  practicalInfoResponse,
  type RpcArgs,
  RpcResponse,
} from "../helpers/live-backend";
import { seedLiveSession } from "../helpers/live-session";
import {
  seedTestkoketExternalInfo,
  TESTKOKET_GROUP_ID,
  TESTKOKET_PLACE_ID,
  TESTKOKET_USER_ID,
  testkoketPlace,
} from "../helpers/testkoket";

const USER_ID = TESTKOKET_USER_ID;
const GROUP_ID = TESTKOKET_GROUP_ID;
const PLACE_ID = TESTKOKET_PLACE_ID;

function openingHours(): OpeningHoursSchedule {
  return {
    days: [
      { code: "Mo", label: "Måndag", intervals: ["10–21"], closed: false, known: true },
      { code: "Tu", label: "Tisdag", intervals: ["10–21"], closed: false, known: true },
      { code: "We", label: "Onsdag", intervals: ["10–21"], closed: false, known: true },
      { code: "Th", label: "Torsdag", intervals: ["10–21"], closed: false, known: true },
      { code: "Fr", label: "Fredag", intervals: ["10–22"], closed: false, known: true },
      { code: "Sa", label: "Lördag", intervals: ["11–22"], closed: false, known: true },
      { code: "Su", label: "Söndag", intervals: [], closed: true, known: true },
    ],
    partiallyParsed: false,
  };
}

async function seedSession(page: Page) {
  const now = new Date().toISOString();
  await seedLiveSession(page, USER_ID);
  await seedTestkoketExternalInfo(page, {
    openingHours: null,
    website: null,
    timezone: "Europe/Stockholm",
    fetchedAt: now,
    attribution: "Platsdata från Geoapify och © OpenStreetMap-bidragsgivare.",
  });
}

async function mockGroup(page: Page, sharedFacts: GroupPlacePracticalInfoResponse["sharedFacts"]) {
  const legacyCalls: string[] = [];
  const legacy = (_args: RpcArgs, rpc: string) => {
    legacyCalls.push(rpc);
    return new RpcResponse(404, {});
  };
  await mockLiveBackend(page, {
    groups: [{ id: GROUP_ID, name: "Testgruppen", role: "member" }],
    groupState: groupState({
      currentUserId: USER_ID,
      group: { id: GROUP_ID, name: "Testgruppen", city: "Stockholm" },
      members: [groupMember({ id: USER_ID, name: "Testanvändare", role: "member" })],
      places: [testkoketPlace()],
    }),
    practicalInfo: practicalInfoResponse({ sharedFacts }),
    rpc: {
      get_cross_group_practical_info_suggestions_v1: legacy,
      apply_cross_group_practical_info_suggestion_v1: legacy,
    },
  });
  return { legacyCalls };
}

async function openPracticalInfo(page: Page) {
  const openingHours = page.getByRole("button", { name: /^Öppettider:/ });
  await expect(openingHours).toBeVisible();
  await openingHours.click();
}

function monthLabel(date: Date) {
  return new Intl.DateTimeFormat("sv-SE", { month: "short", year: "numeric" })
    .format(date)
    .replace(".", "");
}

test("en delad uppgift från en annan grupp visas med ärligt ursprung och utan gruppidentitet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedSession(page);
  const enteredAt = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  const mocked = await mockGroup(page, {
    website: {
      value: "https://www.nya-testkoket.se/",
      enteredAt: enteredAt.toISOString(),
    },
    openingHours: {
      value: openingHours(),
      enteredAt: enteredAt.toISOString(),
    },
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await expect(page.getByRole("link", { name: "Öppna webbplatsen för Testköket" })).toHaveAttribute(
    "href",
    "https://www.nya-testkoket.se/",
  );
  await openPracticalInfo(page);
  await expect(page.getByText("Fredag", { exact: true })).toBeVisible();
  await expect(
    page.getByTestId("place-opening-hours").getByText("10–22", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(`Angivet i Matrundan · ${monthLabel(enteredAt)}`, { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText("Förslag från andra grupper", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Gruppens uppgift/)).toHaveCount(0);
  expect(mocked.legacyCalls).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("en gammal gemensam tid ligger kvar tills någon säger något annat", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedSession(page);
  await mockGroup(page, {
    website: null,
    openingHours: {
      value: openingHours(),
      enteredAt: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await expect(
    page.getByTestId("place-opening-hours").getByText("10–22", { exact: true }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
