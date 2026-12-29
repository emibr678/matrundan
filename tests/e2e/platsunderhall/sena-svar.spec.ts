import { type Page } from "@playwright/test";
import { fromJSON } from "seroval";

import { groupState, mockLiveBackend, RpcResponse } from "../helpers/live-backend";
import { seedLiveSession } from "../helpers/live-session";
import { serverFunctionName } from "../helpers/server-functions";
import { expect, test } from "../helpers/test";
import type { PlaceMaintenanceWorkItem } from "../../../src/lib/matrundan/place-maintenance";
import { DEMO_MATCHES, DEMO_TODO_ITEMS } from "../../../src/lib/matrundan/place-maintenance-demo";

// Platsunderhåll när svaren dröjer eller bara delvis går igenom (Issue #578, A61).
// Inloggat läge med påhittad backend.

const USER_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "33333333-3333-4333-8333-333333333333";

const demoItem = (id: string) => {
  const item = DEMO_TODO_ITEMS.find((candidate) => candidate.workItemId.endsWith(id));
  if (!item) throw new Error(`Saknar demoärende ${id}`);
  return item;
};
const MALMA = demoItem("0002");
const KVARNEN: PlaceMaintenanceWorkItem = {
  ...MALMA,
  workItemId: "10000000-0000-4000-8000-000000000102",
  placeId: "20000000-0000-4000-8000-000000000102",
  name: "Kvarnens Kök",
  address: "Kvarnbacken 3",
};
const KAJKANTEN_REPORTS = [demoItem("0001"), demoItem("0008")];
const MATCH = DEMO_MATCHES[MALMA.workItemId][0];

function serverError(message: string) {
  return new RpcResponse(400, { code: "P0001", message, details: null, hint: null });
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/**
 * Startar Platsunderhåll med en kö som testet styr. `todo` är det servern har
 * kvar att göra. `readFails` får nästa läsning av kön att fela.
 */
async function mockMaintenance(
  page: Page,
  options: {
    todo: PlaceMaintenanceWorkItem[];
    resolve?: (workItemId: string) => unknown;
    link?: (workItemId: string) => Promise<void>;
  },
) {
  const todo = options.todo;
  const state = { readFails: false, resolves: [] as string[], links: [] as string[] };
  await seedLiveSession(page, USER_ID, { fullName: "Kalle", activeGroupId: GROUP_ID });
  await mockLiveBackend(page, {
    groups: [{ id: GROUP_ID, name: "Kompisgänget", emoji: "🍜" }],
    groupState: groupState({
      currentUserId: USER_ID,
      group: { id: GROUP_ID, name: "Kompisgänget" },
    }),
    rpc: {
      get_place_maintenance_access_v1: () => true,
      list_place_maintenance_work_items_v2: () =>
        state.readFails
          ? serverError("Kön kunde inte läsas.")
          : { items: [...todo], total: todo.length, limit: 200, offset: 0 },
      resolve_place_maintenance_work_item_v2: async (args) => {
        const id = String(args._work_item_id);
        state.resolves.push(id);
        const index = todo.findIndex((item) => item.workItemId === id);
        if (index < 0) return serverError("Underhållsärendet är redan avslutat.");
        const reply = await options.resolve?.(id);
        if (reply instanceof RpcResponse) return reply;
        todo.splice(index, 1);
        return "resolved";
      },
    },
    unknownRpc: "empty-list",
  });
  await page.route("**/_serverFn/*", async (route) => {
    const name = serverFunctionName(route.request().url());
    const body = fromJSON(route.request().postDataJSON()) as { data: { workItemId: string } };
    const id = body.data.workItemId;
    let result: unknown = null;
    if (name === "searchPlaceMaintenanceProviderMatches") {
      const place = todo.find((item) => item.workItemId === id);
      result = [{ ...MATCH, name: `${place?.name ?? "Okänt"} & Krog` }];
    } else if (name === "linkPlaceMaintenanceProviderMatch") {
      state.links.push(id);
      await options.link?.(id);
      const index = todo.findIndex((item) => item.workItemId === id);
      if (index >= 0) todo.splice(index, 1);
      result = { workItemId: id };
    } else {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ result, context: {} }),
    });
  });
  return state;
}

function detail(page: Page) {
  return page.getByRole("region", { name: "Ställe att kontrollera" });
}

async function openPlace(page: Page, name: string) {
  const back = page.getByRole("button", { name: "Till listan" });
  if (await back.isVisible()) await back.click();
  await expect(back).toBeHidden();
  await page
    .getByRole("region", { name: "Att göra" })
    .getByRole("button", { name: new RegExp(name) })
    .first()
    .click();
  await expect(detail(page).getByRole("heading", { name })).toBeVisible();
}

async function askToLink(page: Page, name: string) {
  await detail(page).getByRole("button", { name: "Sök kartträff att koppla" }).click();
  await expect(detail(page).getByText(`${name} & Krog`)).toBeVisible();
  await detail(page).getByRole("button", { name: "Koppla", exact: true }).click();
  const question = page.getByRole("alertdialog", { name: "Koppla kartträffen?" });
  await expect(question).toContainText(`Bekräfta att ${name} och ${name} & Krog`);
  return question;
}

test("en sen koppling flyttar inte användaren från det ställe som visas nu", async ({ page }) => {
  await page.clock.install();
  const answer = deferred();
  const backend = await mockMaintenance(page, {
    todo: [MALMA, KVARNEN, ...KAJKANTEN_REPORTS],
    link: () => answer.promise,
  });
  await page.goto("/platsunderhall");

  await openPlace(page, MALMA.name);
  const question = await askToLink(page, MALMA.name);
  await question.getByRole("button", { name: "Koppla", exact: true }).click();
  await page.clock.fastForward(10_000);
  await question.getByRole("button", { name: "Stäng" }).click();
  await expect(question).toHaveCount(0);

  // Användaren går vidare medan kopplingen pågår. Utan hänsyn till det skulle
  // svaret välja stället efter det kopplade, Kvarnens Kök.
  await openPlace(page, "Kajkanten");
  answer.resolve();
  await expect(page.getByText("Kartträffen är kopplad till stället.")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Att göra" }).getByRole("button", { name: /Bistro Malma/ }),
  ).toHaveCount(0);
  await expect(detail(page).getByRole("heading", { name: "Kajkanten" })).toBeVisible();
  await expect(detail(page).getByRole("button", { name: "Klar" })).toBeEnabled();
  expect(backend.links).toEqual([MALMA.workItemId]);
});

test("en gruppåtgärd som delvis gick igenom gör bara om det som återstår", async ({ page }) => {
  const [firstReport, secondReport] = KAJKANTEN_REPORTS;
  let failSecond = true;
  const backend = await mockMaintenance(page, {
    todo: [...KAJKANTEN_REPORTS, MALMA],
    resolve: (id) => {
      if (id !== secondReport.workItemId || !failSecond) return undefined;
      // Den andra rapporten felar och kön går sedan inte att läsa om.
      backend.readFails = true;
      return serverError("Servern svarade inte.");
    },
  });
  await page.goto("/platsunderhall");
  await openPlace(page, firstReport.name);

  const done = detail(page).getByRole("button", { name: "Klar" });
  await done.click();
  await expect(page.getByText("Servern svarade inte.")).toBeVisible();
  expect(backend.resolves).toEqual([firstReport.workItemId, secondReport.workItemId]);

  // Nästa försök skickar bara den rapport som inte är avslutad.
  failSecond = false;
  backend.readFails = false;
  await expect(done).toBeEnabled();
  await done.click();
  await expect(page.getByText("Klart.")).toBeVisible();
  expect(backend.resolves).toEqual([
    firstReport.workItemId,
    secondReport.workItemId,
    secondReport.workItemId,
  ]);
});

test("en koppling med okänt utfall görs inte om förrän kön har lästs om", async ({ page }) => {
  let failLink = true;
  const backend = await mockMaintenance(page, { todo: [MALMA, KVARNEN] });
  // Ett avbrutet svar: servern hann kanske koppla, men webbläsaren fick inget
  // besked, och kön går inte heller att läsa om.
  await page.route("**/_serverFn/*", async (route) => {
    const link = serverFunctionName(route.request().url()) === "linkPlaceMaintenanceProviderMatch";
    if (!link || !failLink) {
      await route.fallback();
      return;
    }
    backend.links.push("avbruten");
    backend.readFails = true;
    await route.abort("connectionreset");
  });
  await page.goto("/platsunderhall");
  await openPlace(page, MALMA.name);
  const question = await askToLink(page, MALMA.name);

  await question.getByRole("button", { name: "Koppla", exact: true }).click();
  await expect(question.getByText(/^Vi kunde inte se om det gick igenom\./)).toBeVisible();
  await expect(question.getByRole("button", { name: "Försök igen" })).toHaveCount(0);
  expect(backend.links).toEqual(["avbruten"]);

  // Kön går att läsa igen och visar att ärendet fortfarande är öppet.
  backend.readFails = false;
  failLink = false;
  await question.getByRole("button", { name: "Kontrollera igen" }).click();
  await question.getByRole("button", { name: "Försök igen" }).click();
  await expect(page.getByText("Kartträffen är kopplad till stället.")).toBeVisible();
  await expect(question).toHaveCount(0);
  expect(backend.links).toEqual(["avbruten", MALMA.workItemId]);
});
