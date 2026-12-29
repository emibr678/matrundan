import { type Page } from "@playwright/test";

import {
  groupMember,
  groupPlace,
  type GroupStateVisit,
  groupState,
  mockLiveBackend,
  RpcResponse,
} from "../helpers/live-backend";
import { CURRENT_GROUP_STATE_RPC } from "../../../src/lib/matrundan/read-model-version";
import { seedLiveSession } from "../helpers/live-session";
import { expect, test } from "../helpers/test";

// Frågor för åtgärder som tar en stund (Issue #578, L8). Inloggat läge med
// påhittad backend, så att svaret kan dröja, fela eller komma fram ändå.

const USER_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "33333333-3333-4333-8333-333333333333";
const PLACE_ID = "55555555-5555-4555-8555-555555555555";
const VISIT_ID = "66666666-6666-4666-8666-666666666666";
const OTHER_VISIT_ID = "67777777-7777-4777-8777-777777777777";

function visit(id: string, date: string): GroupStateVisit {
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

function bistroState(withVisit: boolean) {
  return groupState({
    currentUserId: USER_ID,
    group: { id: GROUP_ID, name: "Kompisgänget", emoji: "🍜", city: "Stockholm" },
    members: [groupMember({ id: USER_ID, name: "Kalle", role: "ägare" })],
    places: [
      groupPlace({
        id: PLACE_ID,
        name: "Bistro Test",
        cuisines: ["Svenskt"],
        occasions: ["avslappnat"],
        address: "Testgatan 1",
        area: "Södermalm",
        lat: 59.31,
        lng: 18.07,
        addedBy: USER_ID,
        origin: "manual",
      }),
    ],
    visits: [
      ...(withVisit ? [visit(VISIT_ID, "2026-09-20")] : []),
      visit(OTHER_VISIT_ID, "2026-08-14"),
    ],
  });
}

/**
 * Startar inloggat läge. `deleteVisit` avgör hur raderingen svarar och
 * `visitExists` vad en ny läsning av gruppen visar.
 */
async function mockLive(
  page: Page,
  deleteVisit: () => Promise<unknown>,
  visitExists: () => boolean,
  /** Ersätter läsningen av gruppen, till exempel för att låta den dröja eller fela. */
  readGroup?: () => unknown,
) {
  const calls: string[] = [];
  await seedLiveSession(page, USER_ID, { fullName: "Kalle", activeGroupId: GROUP_ID });
  await mockLiveBackend(page, {
    groups: [{ id: GROUP_ID, name: "Kompisgänget", emoji: "🍜" }],
    groupState: () => bistroState(visitExists()),
    rpc: {
      delete_original_visit: () => deleteVisit(),
      ...(readGroup
        ? {
            [CURRENT_GROUP_STATE_RPC]: async () =>
              (await readGroup()) ?? bistroState(visitExists()),
          }
        : {}),
    },
    unknownRpc: "empty-list",
    onCall: (rpc) => calls.push(rpc),
  });
  return calls;
}

const READ_ERROR = new RpcResponse(500, {
  code: "XX000",
  message: "Gruppen kunde inte läsas.",
  details: null,
  hint: null,
});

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

const SERVER_ERROR = new RpcResponse(400, {
  code: "P0001",
  message: "Servern svarade inte.",
  details: null,
  hint: null,
});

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
      return [];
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
      return [];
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
  const reads = calls.filter((rpc) => rpc === CURRENT_GROUP_STATE_RPC).length;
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
      return [];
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
      return [];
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

test("avstämningen efter ett fel går att lämna och ett sent besked kommer ändå", async ({
  page,
}) => {
  let exists = true;
  let deletes = 0;
  // Läsningen efter felet dröjer tills testet släpper den.
  let readGate: ReturnType<typeof deferred> | null = null;
  await mockLive(
    page,
    async () => {
      deletes += 1;
      readGate = deferred();
      // Raderingen gick igenom, men svaret kom aldrig fram.
      exists = false;
      return SERVER_ERROR;
    },
    () => exists,
    async () => {
      await readGate?.promise;
    },
  );
  const { sheet, question } = await askToDelete(page);

  await question.getByRole("button", { name: "Radera" }).click();
  await expect(question.getByText(/^Kontrollerar om det ändå gick igenom/)).toBeVisible();
  await expect(question.getByRole("button", { name: "Kontrollerar…" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  const close = question.getByRole("button", { name: "Stäng" });
  await expect(close).toBeEnabled();
  await close.click();
  await expect(question).toHaveCount(0);
  await expect(sheet).toBeVisible();

  readGate!.resolve();
  await expect(page.getByText("Besöket är raderat.")).toBeVisible();
  await expect(sheet).toHaveCount(0);
  expect(deletes).toBe(1);
});

test("ett okänt utfall ger ingen ny radering förrän läget är kontrollerat", async ({ page }) => {
  let deletes = 0;
  let failReads = false;
  await mockLive(
    page,
    async () => {
      deletes += 1;
      if (deletes === 1) {
        failReads = true;
        return SERVER_ERROR;
      }
      return [];
    },
    () => deletes < 2,
    () => (failReads ? READ_ERROR : undefined),
  );
  const { sheet, question } = await askToDelete(page);

  await question.getByRole("button", { name: "Radera" }).click();
  await expect(question.getByRole("alert")).toContainText("Servern svarade inte.");
  await expect(question.getByText(/^Vi kunde inte se om det gick igenom\./)).toBeVisible();
  await expect(question.getByRole("button", { name: "Försök igen" })).toHaveCount(0);
  const recheck = question.getByRole("button", { name: "Kontrollera igen" });
  await expect(recheck).toBeVisible();
  expect(deletes).toBe(1);

  // Läsningen går igenom och visar att besöket finns kvar. Först då får det raderas igen.
  failReads = false;
  await recheck.click();
  const retry = question.getByRole("button", { name: "Försök igen" });
  await expect(retry).toBeVisible();
  expect(deletes).toBe(1);

  await retry.click();
  await expect(page.getByText("Besöket är raderat.")).toBeVisible();
  await expect(sheet).toHaveCount(0);
  expect(deletes).toBe(2);
});

test("samma radering skickas inte igen när besöket öppnas på nytt medan den pågår", async ({
  page,
}) => {
  await page.clock.install();
  let exists = true;
  let deletes = 0;
  const answer = deferred();
  await mockLive(
    page,
    async () => {
      deletes += 1;
      await answer.promise;
      exists = false;
      return [];
    },
    () => exists,
  );
  const { sheet, question } = await askToDelete(page);

  await question.getByRole("button", { name: "Radera" }).click();
  await page.clock.fastForward(10_000);
  await question.getByRole("button", { name: "Stäng" }).click();
  await expect(question).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/visit=/);

  // Samma besök öppnas igen inom appen, så att raderingen fortfarande pågår.
  await page.getByRole("button", { name: /^Öppna besöket på Bistro Test .*sep/ }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Besöksalternativ" }).click();
  await page.getByRole("menuitem", { name: "Radera besöket" }).click();
  await expect(question).toBeVisible();
  const pending = question.getByRole("button", { name: "Raderar…" });
  await expect(pending).toHaveAttribute("aria-disabled", "true");
  await pending.click({ force: true });
  expect(deletes).toBe(1);

  answer.resolve();
  await expect(page.getByText("Besöket är raderat.")).toHaveCount(1);
  await expect(sheet).toHaveCount(0);
  expect(deletes).toBe(1);
});

test("att ta bort ett besök ur en grupp gäller bara den gruppen, även när svaret kommer sent", async ({
  page,
}) => {
  await page.clock.install();
  const OTHER_GROUP_ID = "44444444-4444-4444-8444-444444444444";
  const groups: Record<string, string> = { [GROUP_ID]: "Kompisgänget", [OTHER_GROUP_ID]: "Jobbet" };
  const linkedIn = new Set([GROUP_ID, OTHER_GROUP_ID]);
  const unlinks: string[] = [];
  const answer = deferred();
  await seedLiveSession(page, USER_ID, { fullName: "Kalle", activeGroupId: GROUP_ID });
  await mockLiveBackend(page, {
    groups: Object.entries(groups).map(([id, name]) => ({ id, name, emoji: "🍜" })),
    groupState: (groupId) => {
      const state = bistroState(linkedIn.has(groupId));
      state.group = { ...state.group, id: groupId, name: groups[groupId] };
      state.visits = state.visits.map((item) =>
        item.id === VISIT_ID ? { ...item, linkType: "shared" } : item,
      );
      return state;
    },
    rpc: {
      remove_shared_visit_from_group: async (args) => {
        unlinks.push(String(args._group_id));
        await answer.promise;
        linkedIn.delete(String(args._group_id));
        return null;
      },
    },
    unknownRpc: "empty-list",
  });

  await page.goto(`/besok?visit=${VISIT_ID}`);
  const sheet = page.getByRole("dialog", { name: "Bistro Test" });
  const question = page.getByRole("alertdialog", { name: "Ta bort besöket från gruppen?" });
  async function askToUnlink() {
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Besöksalternativ" }).click();
    await page.getByRole("menuitem", { name: "Ta bort från gruppen" }).click();
    await expect(question).toBeVisible();
  }

  await askToUnlink();
  await question.getByRole("button", { name: "Ta bort" }).click();
  await page.clock.fastForward(10_000);
  await question.getByRole("button", { name: "Stäng" }).click();
  await expect(question).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/visit=/);

  // Samma besök i en annan grupp är en annan åtgärd.
  await page.getByRole("button", { name: "Profil och grupp: Kompisgänget" }).click();
  await page.getByRole("menuitem", { name: /Jobbet/ }).click();
  await expect(page.getByRole("button", { name: "Profil och grupp: Jobbet" })).toBeVisible();
  await page.getByRole("button", { name: /^Öppna besöket på Bistro Test .*sep/ }).click();
  await askToUnlink();
  await expect(question.getByRole("button", { name: "Ta bort" })).not.toHaveAttribute(
    "aria-disabled",
  );

  // Det sena svaret för den första gruppen stänger inget i den andra.
  answer.resolve();
  await expect(page.getByText("Besöket är borttaget från gruppen.")).toBeVisible();
  await expect(question.getByRole("button", { name: "Ta bort" })).toBeVisible();
  await question.getByRole("button", { name: "Avbryt" }).click();
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`visit=${VISIT_ID}`));
  expect(unlinks).toEqual([GROUP_ID]);
});

test("ett fel som gör frågan för hög visar att den fortsätter under knapparna", async ({
  page,
}) => {
  // Låg höjd, som en liggande telefon. Frågan ryms tills felet visas.
  await page.setViewportSize({ width: 360, height: 300 });
  await mockLive(
    page,
    async () => SERVER_ERROR,
    () => true,
  );
  const { question } = await askToDelete(page);
  const footerShadow = () =>
    question
      .getByRole("button", { name: "Avbryt" })
      .evaluate((button) => getComputedStyle(button.parentElement!).boxShadow);
  await expect.poll(footerShadow).toBe("none");

  await question.getByRole("button", { name: "Radera" }).click();
  await expect(question.getByRole("alert")).toContainText("Servern svarade inte.");
  await expect.poll(footerShadow).not.toBe("none");
});
