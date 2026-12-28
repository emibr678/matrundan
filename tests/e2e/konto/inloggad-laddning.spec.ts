import { expect, test } from "../helpers/test";
import {
  CURRENT_GROUP_STATE_RPC,
  PREVIOUS_GROUP_STATE_RPC,
} from "../../../src/lib/matrundan/read-model-version";
import { liveSession, SUPABASE_AUTH_STORAGE_KEY } from "../helpers/live-session";

// Playwrights portabla testmiljö använder http://127.0.0.1:54321 som Supabase-URL.
// Supabase härleder då sin lokala auth-storage key från hostens projektref "127".

test("inloggad laddningsvy renderas utan StoreProvider-krasch", async ({ page }) => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const groupId = "22222222-2222-4222-8222-222222222222";
  const now = new Date().toISOString();

  await page.addInitScript(
    ({ storageKey, session }) => {
      window.localStorage.setItem(storageKey, JSON.stringify(session));
    },
    {
      storageKey: SUPABASE_AUTH_STORAGE_KEY,
      session: liveSession(userId),
    },
  );

  let releaseGroups: (() => void) | undefined;
  const groupsCanRespond = new Promise<void>((resolve) => {
    releaseGroups = resolve;
  });

  await page.route("**/rest/v1/rpc/list_user_groups_v4b", async (route) => {
    await groupsCanRespond;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          id: groupId,
          name: "Testgruppen",
          emoji: "🍽️",
          role: "owner",
          lifecycleStatus: "active",
        },
      ]),
    });
  });

  const appState = {
    currentUserId: userId,
    group: {
      id: groupId,
      name: "Testgruppen",
      emoji: "🍽️",
      city: "",
      createdAt: now,
      ownerId: userId,
      lifecycleStatus: "active",
      archivedAt: null,
      archivedBy: null,
      sharedVisitsCountForProgression: true,
      defaultSearchRadiusKm: 1,
      searchAreas: [],
      homeLocation: null,
    },
    members: [
      {
        id: userId,
        name: "Testanvändare",
        avatar: "🙂",
        avatarImage: null,
        role: "owner",
      },
    ],
    places: [],
    visits: [],
    favorites: [],
    activity: [],
    nextPlaceId: null,
    nextStopDateProposal: null,
  };

  for (const rpc of [
    CURRENT_GROUP_STATE_RPC,
    PREVIOUS_GROUP_STATE_RPC,
    "get_group_app_state_v5m",
    "get_group_app_state_v5l",
    "get_group_app_state_v5k",
    "get_group_app_state_v5j",
    "get_group_app_state_v5i",
    "get_group_app_state_v5h",
    "get_group_app_state_v5g",
    "get_group_app_state_v5f",
  ]) {
    await page.route(`**/rest/v1/rpc/${rpc}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(appState),
      });
    });
  }

  await page.goto("/");

  const pendingGroupMenu = page.getByRole("button", { name: /^Profil och grupp:/ });
  // Självhostad CI kan behöva längre än Playwrights standardtimeout för auth-initiering.
  await expect(pendingGroupMenu).toBeVisible({ timeout: 20_000 });
  await expect(pendingGroupMenu).toHaveAccessibleName("Profil och grupp: Grupp");
  await expect(page.getByText("Något gick snett")).toHaveCount(0);

  await expect(page.getByText("Skapa er första grupp")).toHaveCount(0);
  releaseGroups?.();

  await expect(page.getByRole("button", { name: "Profil och grupp: Testgruppen" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Börja med ett ställe" })).toBeVisible();
  await expect(page.getByText("Något gick snett")).toHaveCount(0);
});
