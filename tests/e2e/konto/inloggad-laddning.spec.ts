import { expect, test } from "../helpers/test";
import { groupState, mockLiveBackend } from "../helpers/live-backend";
import { seedLiveSession } from "../helpers/live-session";

// Playwrights portabla testmiljö använder http://127.0.0.1:54321 som Supabase-URL.
// Supabase härleder då sin lokala auth-storage key från hostens projektref "127".

test("inloggad laddningsvy renderas utan StoreProvider-krasch", async ({ page }) => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const groupId = "22222222-2222-4222-8222-222222222222";

  await seedLiveSession(page, userId);

  let releaseGroups: (() => void) | undefined;
  const groupsCanRespond = new Promise<void>((resolve) => {
    releaseGroups = resolve;
  });

  await mockLiveBackend(page, {
    groups: async () => {
      await groupsCanRespond;
      return [{ id: groupId, name: "Testgruppen" }];
    },
    groupState: groupState({ currentUserId: userId, group: { id: groupId, name: "Testgruppen" } }),
  });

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
