import { type Page } from "@playwright/test";

import { liveSession, SUPABASE_AUTH_STORAGE_KEY } from "./helpers/live-session";
import { expect, test } from "./helpers/test";

// Frågor för åtgärder som tar en stund (Issue #578, L8). Inloggat läge med
// påhittad backend, så att svaret kan dröja, fela eller komma fram ändå.

const USER_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "33333333-3333-4333-8333-333333333333";
const PLACE_ID = "55555555-5555-4555-8555-555555555555";
const VISIT_ID = "66666666-6666-4666-8666-666666666666";
const OTHER_VISIT_ID = "67777777-7777-4777-8777-777777777777";

function visit(id: string, date: string) {
  return {
    id,
    placeId: PLACE_ID,
    date,
    meal: "middag",
    isTakeaway: false,
    createdBy: USER_ID,
    linkType: "original",
    linkedBy: USER_ID,
    linkedAt: `${date}T20:00:00Z`,
    externalParticipantCount: 0,
    countsForProgression: true,
    participantIds: [USER_ID],
    currentUserParticipationStatus: "participant",
    participants: [
      { id: USER_ID, name: "Kalle", avatar: "🙂", avatarImage: null, status: "active" },
    ],
    reviews: [],
    photos: [],
    photo: null,
  };
}

function appState(withVisit: boolean) {
  return {
    currentUserId: USER_ID,
    group: {
      id: GROUP_ID,
      name: "Kompisgänget",
      emoji: "🍜",
      city: "Stockholm",
      createdAt: "2026-01-01T12:00:00Z",
      ownerId: USER_ID,
      lifecycleStatus: "active",
      archivedAt: null,
      archivedBy: null,
      sharedVisitsCountForProgression: true,
      defaultSearchRadiusKm: 1,
      searchAreas: [],
      homeLocation: null,
    },
    members: [{ id: USER_ID, name: "Kalle", avatar: "🙂", avatarImage: null, role: "ägare" }],
    places: [
      {
        id: PLACE_ID,
        name: "Bistro Test",
        category: "restaurang",
        canonicalCategory: "restaurang",
        categoryOverride: null,
        cuisines: ["Svenskt"],
        canonicalCuisines: ["Svenskt"],
        cuisinesOverride: null,
        occasions: ["avslappnat"],
        address: "Testgatan 1",
        area: "Södermalm",
        city: "Stockholm",
        lat: 59.31,
        lng: 18.07,
        website: null,
        canonicalWebsite: null,
        websiteOverride: null,
        openingHoursOverride: null,
        practicalInfoSourceUrl: null,
        practicalInfoSourceNote: null,
        practicalInfoUpdatedBy: null,
        practicalInfoUpdatedByName: null,
        practicalInfoUpdatedAt: null,
        sources: [],
        photo: null,
        notes: null,
        addedBy: USER_ID,
        addedAt: "2026-09-01T12:00:00Z",
        origin: "manual",
        collectionStatus: "active",
        archivedAt: null,
        archivedBy: null,
      },
    ],
    visits: [
      ...(withVisit ? [visit(VISIT_ID, "2026-09-20")] : []),
      visit(OTHER_VISIT_ID, "2026-08-14"),
    ],
    favorites: [],
    activity: [],
    nextPlaceId: null,
    nextStopDateProposal: null,
  };
}

/**
 * Startar inloggat läge. `deleteVisit` avgör hur raderingen svarar och
 * `visitExists` vad en ny läsning av gruppen visar.
 */
async function mockLive(
  page: Page,
  deleteVisit: () => Promise<{ status: number; body: unknown }>,
  visitExists: () => boolean,
) {
  const calls: string[] = [];
  await page.addInitScript(
    ({ storageKey, groupId, session }) => {
      window.localStorage.setItem(storageKey, JSON.stringify(session));
      window.localStorage.setItem("matrundan.activeGroup.v1", groupId);
    },
    {
      storageKey: SUPABASE_AUTH_STORAGE_KEY,
      groupId: GROUP_ID,
      session: liveSession(USER_ID, { fullName: "Kalle" }),
    },
  );
  await page.route("**/auth/v1/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/v1/rpc/**", async (route) => {
    const rpc = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    calls.push(rpc);
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (rpc === "list_user_groups_v4b") {
      return json(200, [
        {
          id: GROUP_ID,
          name: "Kompisgänget",
          emoji: "🍜",
          role: "owner",
          lifecycleStatus: "active",
        },
      ]);
    }
    if (rpc.startsWith("get_group_app_state_v5")) return json(200, appState(visitExists()));
    if (rpc === "delete_original_visit") {
      const answer = await deleteVisit();
      return json(answer.status, answer.body).catch(() => undefined);
    }
    return json(200, []);
  });
  return calls;
}

async function askToDelete(page: Page) {
  await page.goto(`/besok?visit=${VISIT_ID}`);
  const sheet = page.getByRole("dialog", { name: "Bistro Test" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Besöksalternativ" }).click();
  await page.getByRole("menuitem", { name: "Radera besöket" }).click();
  const question = page.getByRole("alertdialog", { name: "Radera besöket på Bistro Test?" });
  await expect(question).toBeVisible();
  // Bekräftelser börjar på det säkra valet.
  await expect(question.getByRole("button", { name: "Avbryt" })).toBeFocused();
  return { sheet, question };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const SERVER_ERROR = {
  status: 400,
  body: { code: "P0001", message: "Servern svarade inte.", details: null, hint: null },
};

test("frågan ligger kvar medan besöket raderas och stänger allt när det är klart", async ({
  page,
}) => {
  let exists = true;
  const answer = deferred();
  await mockLive(
    page,
    async () => {
      await answer.promise;
      exists = false;
      return { status: 200, body: [] };
    },
    () => exists,
  );
  const { sheet, question } = await askToDelete(page);

  await question.getByRole("button", { name: "Radera" }).click();
  const working = question.getByRole("button", { name: "Raderar…" });
  await expect(working).toHaveAttribute("aria-disabled", "true");
  await expect(question.getByRole("button", { name: "Avbryt" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(question).toBeVisible();

  answer.resolve();
  await expect(page.getByText("Besöket är raderat.")).toBeVisible();
  await expect(question).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
  await expect(page).not.toHaveURL(/visit=/);
});

test("ett fel visas i frågan och går att försöka igen", async ({ page }) => {
  let failNext = true;
  let exists = true;
  const calls = await mockLive(
    page,
    async () => {
      if (failNext) {
        failNext = false;
        return SERVER_ERROR;
      }
      exists = false;
      return { status: 200, body: [] };
    },
    () => exists,
  );
  const { sheet, question } = await askToDelete(page);

  await question.getByRole("button", { name: "Radera" }).click();
  await expect(question.getByRole("alert")).toContainText("Servern svarade inte.");
  // Gruppen läses om innan ett nytt försök, så att inget görs två gånger.
  const retry = question.getByRole("button", { name: "Försök igen" });
  await expect(retry).toBeEnabled();
  await expect(retry).not.toHaveAttribute("aria-disabled");
  const reads = calls.filter((rpc) => rpc.startsWith("get_group_app_state_v5")).length;
  expect(reads).toBeGreaterThan(1);
  // Besöket ligger kvar bakom frågan, dolt för hjälpmedel medan frågan är öppen.
  await expect(page.locator("[data-visit-scroller]")).toBeVisible();

  await retry.click();
  await expect(page.getByText("Besöket är raderat.")).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

test("ett fel räknas som klart när besöket ändå är borta", async ({ page }) => {
  let exists = true;
  await mockLive(
    page,
    async () => {
      // Raderingen hann gå igenom, men svaret kom aldrig fram.
      exists = false;
      return SERVER_ERROR;
    },
    () => exists,
  );
  const { sheet, question } = await askToDelete(page);

  await question.getByRole("button", { name: "Radera" }).click();
  await expect(page.getByText("Besöket är raderat.")).toBeVisible();
  await expect(question).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
});

test("ett långsamt svar går att lämna och besked kommer ändå", async ({ page }) => {
  await page.clock.install();
  let exists = true;
  const answer = deferred();
  await mockLive(
    page,
    async () => {
      await answer.promise;
      exists = false;
      return { status: 200, body: [] };
    },
    () => exists,
  );
  const { sheet, question } = await askToDelete(page);

  await question.getByRole("button", { name: "Radera" }).click();
  await expect(question.getByRole("button", { name: "Raderar…" })).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(question.getByText(/^Det tar längre tid än vanligt\./)).toBeVisible();

  await question.getByRole("button", { name: "Stäng" }).click();
  await expect(question).toHaveCount(0);
  await expect(sheet).toBeVisible();

  answer.resolve();
  await expect(page.getByText("Besöket är raderat.")).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

test("ett sent besked stänger inte ett annat besök som hunnit öppnas", async ({ page }) => {
  await page.clock.install();
  let exists = true;
  const answer = deferred();
  await mockLive(
    page,
    async () => {
      await answer.promise;
      exists = false;
      return { status: 200, body: [] };
    },
    () => exists,
  );
  const { question } = await askToDelete(page);

  await question.getByRole("button", { name: "Radera" }).click();
  await page.clock.fastForward(10_000);
  await question.getByRole("button", { name: "Stäng" }).click();
  await expect(question).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/visit=/);

  // Inom appen, så att raderingen fortfarande pågår.
  await page.getByRole("button", { name: /^Öppna besöket på Bistro Test .*aug/ }).click();
  const other = page.getByRole("dialog", { name: "Bistro Test" });
  await expect(other).toBeVisible();

  answer.resolve();
  await expect(page.getByText("Besöket är raderat.")).toBeVisible();
  await expect(other).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`visit=${OTHER_VISIT_ID}`));
});
