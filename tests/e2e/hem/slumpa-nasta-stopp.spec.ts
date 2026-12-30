import type { Page } from "@playwright/test";
import { DEMO_STATE } from "../../../src/lib/matrundan/demo-data";
import type { AppState, Place } from "../../../src/lib/matrundan/types";
import {
  groupMember,
  groupPlace,
  type GroupState,
  groupState,
  mockLiveBackend,
} from "../helpers/live-backend";
import { seedLiveSession } from "../helpers/live-session";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

function place(id: string, name: string, extra: Partial<Place> = {}): Place {
  return { ...DEMO_STATE.places[0], id, name, notes: undefined, photo: undefined, ...extra };
}

const PLACES = [
  place("n1", "Snabba Soppan", { occasions: ["snabbt"] }),
  place("n2", "Lugna Hörnan", { occasions: ["avslappnat"] }),
  place("n3", "Fina Salongen", { occasions: ["middag"] }),
  place("n4", "Otypad Krog", { occasions: [] }),
  place("v1", "Gamla Favoriten", { occasions: ["avslappnat"] }),
  place("s1", "Stängda Luckan", { occasions: ["snabbt"], permanentlyClosed: true }),
];

function stateWith(places: Place[]): AppState {
  return {
    ...DEMO_STATE,
    places,
    visits: [{ ...DEMO_STATE.visits[0], placeId: "v1" }],
    favorites: [],
    activity: [],
    nextPlaceId: null,
    nextStopDateProposal: undefined,
  };
}

async function openHome(page: Page, places = PLACES, nextPlaceId: string | null = null) {
  const proposals = nextPlaceId
    ? [
        {
          id: "first",
          placeId: nextPlaceId,
          proposedBy: "m2",
          createdAt: "2026-12-01T10:00:00Z",
          supports: [],
        },
      ]
    : [];
  const nextStop = {
    revision: 1,
    plannedDate: null,
    plannedTime: null,
    selectedPlaceId: nextPlaceId,
    proposals,
  };
  await page.addInitScript(
    ([state, planning]) => {
      if (window.sessionStorage.getItem("test.prepared")) return;
      window.localStorage.clear();
      window.sessionStorage.clear();
      window.sessionStorage.setItem("test.prepared", "1");
      window.localStorage.setItem("matrundan.state.v1", state);
      window.localStorage.setItem("matrundan.nextStop.v2.g1", planning);
    },
    [JSON.stringify(stateWith(places)), JSON.stringify(nextStop)] as const,
  );
  await page.goto("/?demo=1");
  await expect(
    nextPlaceId ? selected(page) : page.getByRole("heading", { name: "Vad blir nästa ställe?" }),
  ).toBeVisible();
}

const card = (page: Page) => page.getByTestId("next-stop-draw");
const suggestion = (page: Page) => card(page).getByRole("link", { name: /^Öppna / });
const again = (page: Page) => card(page).getByRole("button", { name: "Slumpa igen" });
/** Knappen tar inte emot tryck precis när förslaget har dykt upp. */
async function choose(page: Page, label = "Gör till nästa ställe") {
  await page.waitForTimeout(550);
  await card(page).getByRole("button", { name: label }).click();
}
const selected = (page: Page) => page.locator('[data-next-stop-proposal="selected"]');

async function suggestedName(page: Page) {
  await expect(suggestion(page)).toBeVisible();
  return (await suggestion(page).getAttribute("aria-label"))!.replace("Öppna ", "");
}

test.describe("utan rörelse", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("förslaget är privat tills det väljs och kan ångras", async ({ page }) => {
    await openHome(page);
    await expect(card(page).getByText("4 ställen ni inte har provat")).toBeVisible();
    await card(page).getByRole("button", { name: "Slumpa ställe" }).click();
    const name = await suggestedName(page);
    await expect(page.getByText("Bara du ser det här")).toBeVisible();
    await expectNoHorizontalOverflow(page, "Hem med förslag");

    await expect(selected(page)).toHaveCount(0);

    await choose(page);
    await expect(selected(page).getByRole("heading", { name })).toBeVisible();
    await expect(page.getByText(`${name} är gruppens nästa ställe.`)).toBeVisible();

    await page.getByRole("button", { name: "Ångra" }).click();
    await expect(selected(page)).toHaveCount(0);
    expect(await suggestedName(page)).toBe(name);
  });

  test("alla nya ställen visas en gång innan något kommer igen", async ({ page }) => {
    await openHome(page);
    await card(page).getByRole("button", { name: "Slumpa ställe" }).click();
    const seen = [await suggestedName(page)];
    for (let i = 0; i < 3; i += 1) {
      await again(page).click();
      await expect(suggestion(page)).not.toHaveAccessibleName(`Öppna ${seen.at(-1)}`);
      seen.push(await suggestedName(page));
    }
    expect([...seen].sort()).toEqual([
      "Fina Salongen",
      "Lugna Hörnan",
      "Otypad Krog",
      "Snabba Soppan",
    ]);
    await again(page).click();
    await expect(page.getByText("Du har sett alla 4. Nu börjar det om.")).toBeVisible();

    await card(page).getByRole("button", { name: "Visa förra stället" }).click();
    expect(await suggestedName(page)).toBe(seen.at(-1));
  });

  test("Filter styr urvalet, täcker ett förslag som inte passar och kan backas", async ({
    page,
  }) => {
    await openHome(page);
    await card(page).getByRole("button", { name: "Filter" }).click();
    const sheet = page.getByRole("dialog", { name: "Filter" });
    await sheet.getByRole("button", { name: /^Något extra/ }).click();
    await expect(sheet.getByText("Ett ställe har ingen typ av upplevelse än")).toBeVisible();
    await expectNoHorizontalOverflow(page, "Filter");
    const help = sheet.getByRole("button", { name: "Så fungerar Typ av upplevelse" });
    await help.click();
    await expect(
      sheet.getByRole("region", { name: "Så fungerar Typ av upplevelse" }),
    ).toBeVisible();
    await help.click();
    await sheet.getByRole("button", { name: "Klar · 1 ställe" }).click();
    // Filter ställer bara in urvalet. Det man vill se tar man fram på kortet.
    await expect(sheet).toBeHidden();
    await expect(suggestion(page)).toHaveCount(0);
    await card(page).getByRole("button", { name: "Visa stället" }).click();
    expect(await suggestedName(page)).toBe("Fina Salongen");
    await expect(card(page).getByRole("button", { name: "Rensa filter" })).toBeVisible();

    // Passar stället fortfarande ligger det kvar.
    const trigger = card(page).getByRole("button", { name: "Filter, 1 valda" });
    await trigger.click();
    await sheet.getByRole("button", { name: /^Snabbt & enkelt/ }).click();
    await sheet.getByRole("button", { name: /^Klar · / }).click();
    await expect(sheet).toBeHidden();
    expect(await suggestedName(page)).toBe("Fina Salongen");
    await card(page).getByRole("button", { name: "Filter, 2 valda" }).click();
    await sheet.getByRole("button", { name: /^Snabbt & enkelt/ }).click();
    await sheet.getByRole("button", { name: /^Klar · / }).click();
    await expect(sheet).toBeHidden();

    // Ett ställe som inte passar göms, men inget nytt slumpas.
    await trigger.click();
    await sheet.getByRole("button", { name: /^Något extra/ }).click();
    await sheet.getByRole("button", { name: /^Återbesök/ }).click();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(
      card(page).getByRole("paragraph").filter({ hasText: "1 återbesök" }),
    ).toBeVisible();
    await expect(suggestion(page)).toHaveCount(0);

    await card(page).getByRole("button", { name: "Visa förra stället" }).click();
    expect(await suggestedName(page)).toBe("Fina Salongen");
  });

  test("förslaget finns kvar när man har läst om stället", async ({ page }) => {
    await openHome(page);
    await card(page).getByRole("button", { name: "Slumpa ställe" }).click();
    const name = await suggestedName(page);
    await suggestion(page).click();
    await expect(page).toHaveURL(/\/matstallen\/n\d/);
    await page.goBack();
    expect(await suggestedName(page)).toBe(name);
  });

  test("omladdning och byte av flik börjar om, men upprepar inte det senaste", async ({ page }) => {
    await openHome(page, [PLACES[0], PLACES[1]]);
    const question = page.getByRole("heading", { name: "Vad blir nästa ställe?" });
    const draw = card(page).getByRole("button", { name: "Slumpa ställe" });
    await draw.click();
    const first = await suggestedName(page);

    await page.reload();
    await expect(question).toBeVisible();
    await expect(suggestion(page)).toHaveCount(0);
    await draw.click();
    expect(await suggestedName(page)).not.toBe(first);

    await page.getByRole("link", { name: "Matställen", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Matställen", level: 1 })).toBeVisible();
    await page.getByRole("link", { name: "Hem", exact: true }).click();
    await expect(question).toBeVisible();
    await expect(suggestion(page)).toHaveCount(0);
  });

  test("ett otåligt extra tryck väljer inte åt gruppen", async ({ page }) => {
    await openHome(page);
    await expect(card(page).getByRole("button", { name: "Slumpa ställe" })).toBeVisible();
    // Trycken sker inne på sidan, så att de säkert kommer tätt.
    await card(page).evaluate(async (element) => {
      const press = (label: string) =>
        [...element.querySelectorAll("button")]
          .find((button) => button.textContent?.trim() === label)!
          .click();
      press("Slumpa ställe");
      await new Promise((resolve) => setTimeout(resolve, 100));
      press("Gör till nästa ställe");
    });
    await expect(suggestion(page)).toBeVisible();
    await expect(selected(page)).toHaveCount(0);
  });

  test("allt provat ger återbesök direkt", async ({ page }) => {
    await openHome(page, [PLACES[4]]);
    await expect(card(page).getByText("Ni har provat allt. Dags för ett återbesök?")).toBeVisible();
    await card(page).getByRole("button", { name: "Visa stället" }).click();
    expect(await suggestedName(page)).toBe("Gamla Favoriten");
    await expect(card(page).getByText(/^Återbesök, senast/)).toBeVisible();
    await expect(again(page)).toHaveCount(0);
  });

  test("kortet har samma höjd före och efter, även med ett långt namn", async ({ page }) => {
    const long = place("l1", "Restaurang Den Gyllene Svanen vid Kungsportsavenyn", {
      cuisines: ["nordiskt", "smakmeny"],
      area: "Inom Vallgraven och Nordstaden",
    });
    await openHome(page, [long, PLACES[4]]);
    const before = (await card(page).boundingBox())!.height;
    await card(page).getByRole("button", { name: "Visa stället" }).click();
    await suggestedName(page);
    expect(Math.abs((await card(page).boundingBox())!.height - before)).toBeLessThanOrEqual(1);
  });
});

test.describe("när gruppen redan har ett nästa ställe", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  // Demoläget behåller bara planerade ställen vars id finns i den vanliga demogruppen.
  const DECIDED = place("p5", "Redan Bestämt");
  const sheet = (page: Page) => page.getByRole("dialog", { name: "Förslag på nästa ställe" });
  const openQueue = async (page: Page) => {
    await page.getByRole("button", { name: "Föreslå ställe" }).click();
    await expect(sheet(page).getByRole("heading", { name: "Vad vill du föreslå?" })).toBeVisible();
    await expect(suggestion(page)).toHaveCount(0);
    await card(page).getByRole("button", { name: "Slumpa ställe" }).click();
  };
  const queued = (page: Page) => page.locator('[data-next-stop-proposal="alternative"]');

  test("stället är privat tills det föreslås och kan ångras", async ({ page }) => {
    await openHome(page, [DECIDED, ...PLACES], DECIDED.id);
    await openQueue(page);
    const name = await suggestedName(page);
    expect(name).not.toBe(DECIDED.name);
    await expect(
      sheet(page).getByText("Gruppen ser inget förrän du föreslår stället."),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page, "Förslag på nästa ställe");

    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
    await expect(queued(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Föreslå ställe" })).toBeFocused();

    await openQueue(page);
    const chosen = await suggestedName(page);
    expect(chosen).not.toBe(name);
    await choose(page, "Föreslå för gruppen");
    await expect(
      page.getByText(`${chosen} lades till bland förslagen på nästa ställe.`),
    ).toBeVisible();
    await expect(sheet(page)).toBeHidden();
    await expect(queued(page).getByRole("link", { name: `Öppna ${chosen}` })).toBeInViewport();
    await expect(selected(page)).toContainText(DECIDED.name);

    await page.getByRole("button", { name: "Ångra" }).click();
    await expect(queued(page)).toHaveCount(0);
  });

  test("Filter stängs utan att arket under försvinner", async ({ page }) => {
    await openHome(page, [DECIDED, ...PLACES], DECIDED.id);
    await openQueue(page);
    await suggestedName(page);
    await sheet(page).getByRole("button", { name: "Filter" }).click();
    const filter = page.getByRole("dialog", { name: "Filter" });
    await filter.getByRole("button", { name: /^Återbesök/ }).click();
    await page.keyboard.press("Escape");
    await expect(filter).toBeHidden();
    await expect(sheet(page).getByRole("heading", { name: "Vad vill du föreslå?" })).toBeVisible();
    await sheet(page).getByRole("button", { name: "Visa stället" }).click();
    expect(await suggestedName(page)).toBe("Gamla Favoriten");
  });

  test("arket och förslaget finns kvar när man har läst om stället", async ({ page }) => {
    await openHome(page, [DECIDED, ...PLACES], DECIDED.id);
    await openQueue(page);
    const name = await suggestedName(page);
    await suggestion(page).click();
    await expect(page).toHaveURL(/\/matstallen\/n\d/);
    await page.goBack();
    await expect(sheet(page)).toBeVisible();
    expect(await suggestedName(page)).toBe(name);
  });

  test("finns inget kvar att föreslå sägs det direkt", async ({ page }) => {
    await openHome(page, [DECIDED], DECIDED.id);
    await page.getByRole("button", { name: "Föreslå ställe" }).click();
    await expect(page.getByText(/finns redan i planeringen/)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
  });
});

test("kupan avslöjar ett ställe och går att hoppa över", async ({ page }) => {
  await openHome(page);
  const draw = card(page).getByRole("button", { name: "Slumpa ställe" });
  await draw.click();
  await expect(suggestion(page)).toHaveCount(0);
  // Ett tryck till medan kupan rör sig hoppar fram i stället för att slumpa på nytt.
  await draw.click();
  await expect(suggestion(page)).toBeVisible({ timeout: 1500 });
  await expect(page.getByTestId("next-stop-cloche")).toHaveAttribute("data-open", "true");
  await expect(card(page).getByRole("button", { name: "Visa förra stället" })).toHaveCount(0);

  await again(page).click();
  await expect(card(page).getByRole("button", { name: "Visa förra stället" })).toBeVisible();
  await expect(suggestion(page)).toBeVisible();
});

const ME = "11111111-1111-4111-8111-111111111111";
const KIM = "22222222-2222-4222-8222-222222222222";
const GROUP = "33333333-3333-4333-8333-333333333333";
const MINE = "55555555-5555-4555-8555-555555555555";
const KIMS = "56666666-6666-4666-8666-666666666666";

type Proposal = NonNullable<GroupState["nextStop"]>["proposals"][number];

const proposal = (id: string, placeId: string, proposedBy: string): Proposal => ({
  id,
  placeId,
  proposedBy,
  createdAt: "2026-12-30T10:00:00Z",
  supports: [],
});

/** Inloggad grupp där `afterPropose` är planeringen som finns efter mitt val. */
async function openLiveHome(page: Page, afterPropose: Proposal[]) {
  const calls: string[] = [];
  let proposals: Proposal[] = [];
  await seedLiveSession(page, ME, { activeGroupId: GROUP });
  await mockLiveBackend(page, {
    groups: [{ id: GROUP, name: "Kompisgänget" }],
    groupState: () =>
      groupState({
        currentUserId: ME,
        group: { id: GROUP, name: "Kompisgänget" },
        members: [groupMember({ id: ME, name: "Kalle" }), groupMember({ id: KIM, name: "Kim" })],
        places: [
          groupPlace({ id: MINE, name: "Mitt Val", addedBy: ME, occasions: ["snabbt"] }),
          groupPlace({ id: KIMS, name: "Kims Val", addedBy: KIM, occasions: ["middag"] }),
        ],
        nextStop: proposals.length
          ? {
              revision: 2,
              plannedDate: null,
              plannedTime: null,
              selectedPlaceId: proposals[0].placeId,
              proposals,
            }
          : null,
      }),
    rpc: {
      propose_next_stop_place_v2: () => {
        proposals = afterPropose;
        return afterPropose.find((item) => item.placeId === MINE)?.id;
      },
      withdraw_next_stop_place_v2: (args) => {
        proposals = proposals.filter((item) => item.id !== args._proposal_id);
        return null;
      },
    },
    unknownRpc: "empty-list",
    onCall: (rpc) => {
      if (/next_stop/.test(rpc)) calls.push(rpc);
    },
  });
  await page.goto("/");
  await card(page).getByRole("button", { name: "Filter" }).click();
  const sheet = page.getByRole("dialog", { name: "Filter" });
  await sheet.getByRole("button", { name: /^Snabbt & enkelt/ }).click();
  await sheet.getByRole("button", { name: "Klar · 1 ställe" }).click();
  await card(page).getByRole("button", { name: "Visa stället" }).click();
  expect(await suggestedName(page)).toBe("Mitt Val");
  expect(calls).toEqual([]);
  return calls;
}

test.describe("inloggad", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("valet når gruppen först med Gör till nästa ställe och kan ångras", async ({ page }) => {
    const calls = await openLiveHome(page, [proposal("a1", MINE, ME)]);
    await choose(page);
    await expect(page.getByText("Mitt Val är gruppens nästa ställe.")).toBeVisible();
    await page.getByRole("button", { name: "Ångra" }).click();
    await expect(selected(page)).toHaveCount(0);
    expect(calls).toEqual(["propose_next_stop_place_v2", "withdraw_next_stop_place_v2"]);
  });

  test("hinner någon annan före hamnar valet bland förslagen, och det sägs", async ({ page }) => {
    await openLiveHome(page, [proposal("b1", KIMS, KIM), proposal("b2", MINE, ME)]);
    await choose(page);
    await expect(selected(page).getByRole("heading", { name: "Kims Val" })).toBeVisible();
    await expect(
      page.getByText("Gruppen har redan ett nästa ställe. Mitt Val ligger bland förslagen."),
    ).toBeVisible();
  });

  test("någon annans förslag på samma ställe går inte att ångra", async ({ page }) => {
    await openLiveHome(page, [proposal("c1", MINE, KIM)]);
    await choose(page);
    await expect(page.getByText("Mitt Val är gruppens nästa ställe.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ångra" })).toHaveCount(0);
  });
});

test("tallriken flyttar in i planeringen och lämnar inget efter sig", async ({ page }) => {
  await openHome(page);
  await card(page).getByRole("button", { name: "Slumpa ställe" }).click();
  await card(page).getByTestId("next-stop-cloche").click();
  const first = await suggestedName(page);
  await choose(page);
  await expect(selected(page).getByRole("link", { name: `Öppna ${first}` })).toBeFocused();

  await page.getByRole("button", { name: "Föreslå ställe" }).click();
  await card(page).getByRole("button", { name: "Slumpa ställe" }).click();
  await card(page).getByTestId("next-stop-cloche").click();
  const second = await suggestedName(page);
  await choose(page, "Föreslå för gruppen");
  const queued = page.locator('[data-next-stop-proposal="alternative"]');
  await expect(queued.getByRole("link", { name: `Öppna ${second}` })).toBeInViewport();
  await expect(page.locator("[data-arrival-ghost]")).toHaveCount(0);
  await expect(queued.locator('[data-arrive="plate"]')).toBeVisible();
});
