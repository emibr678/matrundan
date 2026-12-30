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

async function openHome(page: Page, places = PLACES) {
  await page.addInitScript((state) => {
    if (window.sessionStorage.getItem("test.prepared")) return;
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem("test.prepared", "1");
    window.localStorage.setItem("matrundan.state.v1", JSON.stringify(state));
  }, stateWith(places));
  await page.goto("/?demo=1");
  await expect(page.getByRole("heading", { name: "Vad blir nästa stopp?" })).toBeVisible();
}

const card = (page: Page) => page.getByTestId("next-stop-draw");
const suggestion = (page: Page) => card(page).getByRole("link", { name: /^Öppna / });
const again = (page: Page) => card(page).getByRole("button", { name: "Slumpa igen" });
/** Knappen tar inte emot tryck precis när förslaget har dykt upp. */
async function choose(page: Page) {
  await page.waitForTimeout(550);
  await card(page).getByRole("button", { name: "Gör till nästa stopp" }).click();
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
    await card(page).getByRole("button", { name: "Slumpa förslag" }).click();
    const name = await suggestedName(page);
    await expect(page.getByText("Bara du ser förslaget")).toBeVisible();
    await expectNoHorizontalOverflow(page, "Hem med förslag");

    await expect(selected(page)).toHaveCount(0);

    await choose(page);
    await expect(selected(page).getByRole("heading", { name })).toBeVisible();
    await expect(page.getByText(`${name} är gruppens nästa stopp.`)).toBeVisible();

    await page.getByRole("button", { name: "Ångra" }).click();
    await expect(selected(page)).toHaveCount(0);
    expect(await suggestedName(page)).toBe(name);
  });

  test("alla nya ställen visas en gång innan något kommer igen", async ({ page }) => {
    await openHome(page);
    await card(page).getByRole("button", { name: "Slumpa förslag" }).click();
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

    await card(page).getByRole("button", { name: "Visa förra förslaget" }).click();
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
    await sheet.getByRole("button", { name: "Visa stället" }).click();
    expect(await suggestedName(page)).toBe("Fina Salongen");
    await expect(card(page).getByRole("button", { name: "Rensa filter" })).toBeVisible();

    // Byter man val och stänger slumpas inget, men ett ställe som inte passar göms.
    const trigger = card(page).getByRole("button", { name: "Filter, 1 valda" });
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

    await card(page).getByRole("button", { name: "Visa förra förslaget" }).click();
    expect(await suggestedName(page)).toBe("Fina Salongen");
  });

  test("förslaget finns kvar när man har läst om stället", async ({ page }) => {
    await openHome(page);
    await card(page).getByRole("button", { name: "Slumpa förslag" }).click();
    const name = await suggestedName(page);
    await suggestion(page).click();
    await expect(page).toHaveURL(/\/matstallen\/n\d/);
    await page.goBack();
    expect(await suggestedName(page)).toBe(name);
  });

  test("omladdning och byte av flik börjar om, men upprepar inte det senaste", async ({ page }) => {
    await openHome(page, [PLACES[0], PLACES[1]]);
    const question = page.getByRole("heading", { name: "Vad blir nästa stopp?" });
    const draw = card(page).getByRole("button", { name: "Slumpa förslag" });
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
    await expect(card(page).getByRole("button", { name: "Slumpa förslag" })).toBeVisible();
    // Trycken sker inne på sidan, så att de säkert kommer tätt.
    await card(page).evaluate(async (element) => {
      const press = (label: string) =>
        [...element.querySelectorAll("button")]
          .find((button) => button.textContent?.trim() === label)!
          .click();
      press("Slumpa förslag");
      await new Promise((resolve) => setTimeout(resolve, 100));
      press("Gör till nästa stopp");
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

test("kupan avslöjar ett ställe och går att hoppa över", async ({ page }) => {
  await openHome(page);
  const draw = card(page).getByRole("button", { name: "Slumpa förslag" });
  await draw.click();
  await expect(suggestion(page)).toHaveCount(0);
  // Ett tryck till medan kupan rör sig hoppar fram i stället för att slumpa på nytt.
  await draw.click();
  await expect(suggestion(page)).toBeVisible({ timeout: 1500 });
  await expect(page.getByTestId("next-stop-cloche")).toHaveAttribute("data-open", "true");
  await expect(card(page).getByRole("button", { name: "Visa förra förslaget" })).toHaveCount(0);

  await again(page).click();
  await expect(card(page).getByRole("button", { name: "Visa förra förslaget" })).toBeVisible();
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
  await sheet.getByRole("button", { name: "Visa stället" }).click();
  expect(await suggestedName(page)).toBe("Mitt Val");
  expect(calls).toEqual([]);
  return calls;
}

test.describe("inloggad", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("valet når gruppen först med Gör till nästa stopp och kan ångras", async ({ page }) => {
    const calls = await openLiveHome(page, [proposal("a1", MINE, ME)]);
    await choose(page);
    await expect(page.getByText("Mitt Val är gruppens nästa stopp.")).toBeVisible();
    await page.getByRole("button", { name: "Ångra" }).click();
    await expect(selected(page)).toHaveCount(0);
    expect(calls).toEqual(["propose_next_stop_place_v2", "withdraw_next_stop_place_v2"]);
  });

  test("hinner någon annan före hamnar valet på tur, och det sägs", async ({ page }) => {
    await openLiveHome(page, [proposal("b1", KIMS, KIM), proposal("b2", MINE, ME)]);
    await choose(page);
    await expect(selected(page).getByRole("heading", { name: "Kims Val" })).toBeVisible();
    await expect(
      page.getByText("Gruppen har redan ett nästa stopp. Mitt Val ligger på tur."),
    ).toBeVisible();
  });

  test("någon annans förslag på samma ställe går inte att ångra", async ({ page }) => {
    await openLiveHome(page, [proposal("c1", MINE, KIM)]);
    await choose(page);
    await expect(page.getByText("Mitt Val är gruppens nästa stopp.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ångra" })).toHaveCount(0);
  });
});
