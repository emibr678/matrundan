import { expect, test } from "../helpers/test";
import { CURRENT_GROUP_STATE_RPC } from "../../../src/lib/matrundan/read-model-version";
import { groupState, mockLiveBackend } from "../helpers/live-backend";
import { seedLiveSession } from "../helpers/live-session";

// Playwrights portabla testmiljö använder http://127.0.0.1:54321 som Supabase-URL.
// Supabase härleder då sin lokala auth-storage key från hostens projektref "127".

test("session och gruppbyte behåller kontinuitet medan grupper och bilder laddas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const userId = "11111111-1111-4111-8111-111111111111";
  const groupId = "22222222-2222-4222-8222-222222222222";
  const otherGroupId = "33333333-3333-4333-8333-333333333333";
  const now = new Date().toISOString();

  await seedLiveSession(page, userId);

  let releaseGroups: (() => void) | undefined;
  const groupsCanRespond = new Promise<void>((resolve) => {
    releaseGroups = resolve;
  });

  let groupListCalls = 0;
  const groups = async () => {
    groupListCalls += 1;
    await groupsCanRespond;
    return [
      { id: groupId, name: "Grupp A" },
      { id: otherGroupId, name: "Grupp B" },
    ];
  };

  const appState = groupState({
    currentUserId: userId,
    group: { id: groupId, name: "Grupp A" },
    visits: [
      {
        id: "visit-1",
        placeId: "not-yet-collected",
        date: "2026-10-02",
        meal: "middag",
        createdBy: userId,
        linkType: "original",
        linkedBy: userId,
        linkedAt: now,
        externalParticipantCount: 0,
        countsForProgression: true,
        participantIds: [userId],
        participants: [],
        reviews: [],
        photo: {
          storagePath: "group/visit/photo.jpg",
          uploadedBy: userId,
          mimeType: "image/jpeg",
          byteSize: 100,
          width: 100,
          height: 100,
          updatedAt: now,
        },
      },
    ],
  });

  let releasePhotos!: () => void;
  const photosCanRespond = new Promise<void>((resolve) => {
    releasePhotos = resolve;
  });
  await page.route("**/storage/v1/object/sign/visit-photos", async (route) => {
    await photosCanRespond;
    await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
  let releaseB!: () => void;
  let releaseLateA!: () => void;
  const bCanRespond = new Promise<void>((resolve) => {
    releaseB = resolve;
  });
  const lateACanRespond = new Promise<void>((resolve) => {
    releaseLateA = resolve;
  });
  const reads = new Map<string, number>();
  await mockLiveBackend(page, {
    groups,
    rpc: {
      [CURRENT_GROUP_STATE_RPC]: async (args) => {
        const id = args._group_id as string;
        const count = (reads.get(id) ?? 0) + 1;
        reads.set(id, count);
        if (id === otherGroupId && count === 1) await bCanRespond;
        if (id === groupId && count === 2) await lateACanRespond;
        return {
          ...appState,
          group: { ...appState.group, id, name: id === groupId ? "Grupp A" : "Grupp B" },
        };
      },
    },
  });

  await page.goto("/");

  const pendingGroupMenu = page.getByRole("button", { name: /^Profil och grupp:/ });
  // Självhostad CI kan behöva längre än Playwrights standardtimeout för auth-initiering.
  await expect(pendingGroupMenu).toBeVisible({ timeout: 20_000 });
  await expect(pendingGroupMenu).toHaveAccessibleName("Profil och grupp: Grupp");
  await expect(page.getByText("Något gick snett")).toHaveCount(0);

  await expect(page.getByText("Skapa er första grupp")).toHaveCount(0);
  expect(groupListCalls).toBe(1);
  releaseGroups?.();

  await expect(page.getByRole("button", { name: "Profil och grupp: Grupp A" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Börja med ett ställe" })).toBeVisible();
  await expect(page.getByText("Något gick snett")).toHaveCount(0);
  await expect(page.getByText("Hämtar gruppens data…")).toHaveCount(0);
  expect(groupListCalls).toBe(1);
  const widths = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);

  await page.getByRole("button", { name: "Profil och grupp: Grupp A" }).click();
  await page.getByRole("menuitem", { name: /Grupp B/ }).click();
  await expect(page.getByText("Hämtar gruppens data…")).toBeVisible();
  releaseB();
  await expect(page.getByRole("heading", { name: "Börja med ett ställe" })).toBeVisible();

  await page.getByRole("button", { name: "Profil och grupp: Grupp B" }).click();
  await page.getByRole("menuitem", { name: /Grupp A/ }).click();
  // A:s nya RPC är avsiktligt blockerad: tidigare bekräftat innehåll ska ändå synas.
  await expect.poll(() => reads.get(groupId)).toBe(2);
  await expect(page.getByRole("heading", { name: "Börja med ett ställe" })).toBeVisible();
  await expect(page.getByText("Hämtar gruppens data…")).toHaveCount(0);

  await page.getByRole("button", { name: "Profil och grupp: Grupp A" }).click();
  await page.getByRole("menuitem", { name: /Grupp B/ }).click();
  releaseLateA();
  releasePhotos();
  await expect.poll(() => reads.get(otherGroupId)).toBe(2);
  await expect(page.getByRole("button", { name: "Profil och grupp: Grupp B" })).toBeVisible();
  await expect(page.getByText("Hämtar gruppens data…")).toHaveCount(0);
});
