import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Map as MapLibreMap } from "maplibre-gl";
import { fromJSON } from "seroval";
import * as osmSearch from "../../src/lib/matrundan/osm-search-v2";
import {
  CURRENT_GROUP_STATE_RPC,
  PREVIOUS_GROUP_STATE_RPC,
} from "../../src/lib/matrundan/read-model-version";

const actor = "38900000-0000-4000-8000-000000000001";
const group = "38910000-0000-4000-8000-000000000001";
const placeId = "38920000-0000-4000-8000-000000000001";
const canonical = {
  placeId,
  name: "Åströms mycket långa namn på ett litet kvarterscafé",
  category: "café",
  cuisines: ["Svenskt"],
  address: "Skolvägen 3, Stockholm",
  city: "Stockholm",
  area: null,
  lat: 59,
  lng: 18,
  groupStatus: "not_linked",
  version: "a".repeat(32),
};
const provider = {
  kind: "provider",
  resultKey: "provider:geoapify:389-map",
  externalId: "389-map",
  provider: "geoapify",
  name: "Astroms mycket langa namn pa ett litet kvarterscafe",
  category: "café",
  cuisines: ["Svenskt"],
  address: "Testgatan 1",
  city: "Teststad",
  lat: 59,
  lng: 18,
  identity: {
    providerPlaceId: "389-map",
    providerVersion: "b".repeat(32),
    knownPlace: null,
    candidates: [{ ...canonical, matchKind: "strong", distanceKm: 0.01, canConfirmSource: true }],
    reviewRequired: true,
    identityConflict: false,
  },
};

async function setup(
  page: Page,
  options: {
    member?: boolean;
    emptyAreas?: boolean;
    /** Number of "changed" replies before the first save succeeds. */
    firstSaveChanged?: number;
    /** Hold the save reply until releaseFirstSave() is called. */
    holdFirstSave?: boolean;
    conflict?: boolean;
    competitor?: boolean;
    unconfirmed?: boolean;
    stale?: boolean;
    manual?: boolean;
    providerOnly?: boolean;
    internalOnly?: boolean;
    archived?: boolean;
    active?: boolean;
    finalProvider?: "hit" | "none" | "error";
    internalManual?: boolean;
    hintFixtures?: boolean;
    longOutsideHint?: boolean;
    hintSearchFailsOnce?: boolean;
    hintPartialOnce?: boolean;
    hintResolution?: "slow" | "fail-once";
    mapPaging?: boolean;
    mixedSearchPresentation?: boolean;
    mapPagingExtra?: boolean;
    mapDense?: boolean;
    mapFailOnce?: boolean;
    morePartialOnce?: boolean;
    holdFirstMore?: boolean;
    holdInitialFilter?: string;
  } = {},
) {
  const now = new Date().toISOString(),
    expires = Math.floor(Date.now() / 1000) + 3600;
  await page.addInitScript(
    ({ actor, now, expires }) => {
      localStorage.setItem(
        "sb-127-auth-token",
        JSON.stringify({
          access_token: `test.${btoa(JSON.stringify({ sub: actor, aud: "authenticated", role: "authenticated", exp: expires }))}.signature`,
          refresh_token: "fixture",
          token_type: "bearer",
          expires_in: 3600,
          expires_at: expires,
          user: {
            id: actor,
            aud: "authenticated",
            role: "authenticated",
            email: "fixture@example.invalid",
            email_confirmed_at: now,
            created_at: now,
            updated_at: now,
            app_metadata: { provider: "google", providers: ["google"] },
            user_metadata: { full_name: "Testaren" },
            identities: [],
            is_anonymous: false,
          },
        }),
      );
    },
    { actor, now, expires },
  );
  let saved = false;
  const confirmations: unknown[] = [];
  const manualRequests: unknown[] = [];
  let hintResolutionAttempts = 0;
  let hintSearches = 0;
  const mapSearchCalls: Array<{ filter: string; offset: number }> = [];
  let mapRefillFailures = 0;
  let heldFirstMore = false;
  let releaseFirstMore: () => void = () => {};
  const firstMoreGate = new Promise<void>((resolve) => {
    releaseFirstMore = resolve;
  });
  const moreBudgets: Array<{ requests: number; credits: number }> = [];
  const ambiguousCandidates = [
    { ...provider.identity.candidates[0], canConfirmSource: false },
    {
      ...provider.identity.candidates[0],
      placeId: "38920000-0000-4000-8000-000000000002",
      name: "Åströms annex",
      address: "",
      matchKind: "possible",
      distanceKm: 0.08,
      canConfirmSource: false,
    },
  ];
  let firstSaved = false;
  let releaseFirstSave = () => {};
  const firstSaveGate = new Promise<void>((resolve) => (releaseFirstSave = resolve));
  const firstSaves: unknown[] = [];
  const appState = () => ({
    currentUserId: actor,
    group: {
      id: group,
      name: "Testgruppen",
      emoji: "🍽️",
      city: "Teststad",
      createdAt: now,
      ownerId: actor,
      lifecycleStatus: "active",
      sharedVisitsCountForProgression: true,
      defaultSearchRadiusKm: firstSaved ? 3 : 1,
      searchAreas: options.emptyAreas
        ? firstSaved
          ? [
              {
                id: "saved-first",
                label: "Stationsgatan 2",
                lat: 59.0105,
                lng: 18,
                provider: "geoapify",
                placeId: "verified-address-2",
                searchMode: "point",
              },
            ]
          : []
        : [
            {
              id: "area-1",
              label: "Teststad",
              lat: 59,
              lng: 18,
              provider: "geoapify",
              placeId: "area-provider",
              searchMode: "point",
            },
          ],
      homeLocation: null,
    },
    members: [
      { id: actor, name: "Testaren", avatar: "🙂", role: options.member ? "medlem" : "ägare" },
    ],
    places: [
      ...(options.manual
        ? [
            {
              id: "38920000-0000-4000-8000-000000000010",
              name: "Espresso House",
              category: "café",
              cuisines: [],
              occasions: [],
              address: "Stationsgatan 1",
              city: "Teststad",
              lat: 59.01,
              lng: 18,
              addedBy: actor,
              addedAt: now,
              collectionStatus: "active",
              origin: "provider",
              sources: [{ provider: "geoapify", providerPlaceId: "known-chain", status: "active" }],
            },
          ]
        : []),
      ...(saved
        ? [
            {
              id: placeId,
              name: options.manual ? "Espresso House" : canonical.name,
              category: "café",
              cuisines: ["Svenskt"],
              occasions: [],
              address: options.manual ? "Stationsgatan 2" : canonical.address,
              city: canonical.city,
              lat: options.manual ? 59.0105 : 59,
              lng: 18,
              addedBy: actor,
              addedAt: now,
              collectionStatus: "active",
              origin: "manual",
              sources: [],
            },
          ]
        : []),
    ],
    visits: [],
    favorites: [],
    activity: [],
    nextPlaceId: null,
    nextStopDateProposal: null,
  });
  await page.route("**/rest/v1/user_guidance_state*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/rest/v1/rpc/*", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const body =
      name === "list_user_groups_v4b"
        ? [
            {
              id: group,
              name: "Testgruppen",
              emoji: "🍽️",
              role: options.member ? "member" : "owner",
              lifecycleStatus: "active",
            },
          ]
        : [CURRENT_GROUP_STATE_RPC, PREVIOUS_GROUP_STATE_RPC].includes(name!)
          ? appState()
          : name === "link_canonical_place_to_group_v1"
            ? ((saved = true), { status: "linked", placeId })
            : name === "find_reusable_manual_place_candidates_v2" && options.internalManual
              ? [
                  {
                    ...canonical,
                    name: "Espresso House",
                    address: "Stationsgatan 2",
                    lat: 59.0105,
                    matchKind: "exact",
                    distanceKm: 0.007,
                  },
                ]
              : name === "create_manual_place_fallback_v2"
                ? (manualRequests.push(JSON.parse(route.request().postData()!)),
                  (saved = true),
                  { placeId, improvementCandidate: true })
                : [];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  await page.route("**/_serverFn/*", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    let name = "";
    try {
      name = JSON.parse(Buffer.from(id, "base64url").toString()).export;
    } catch {
      await route.continue();
      return;
    }
    let reply: unknown = [];
    const projectedCanonical = {
      ...canonical,
      groupStatus: options.archived
        ? "archived"
        : options.active
          ? "active"
          : canonical.groupStatus,
    };
    if (name.startsWith("searchPlaceDiscovery"))
      reply = {
        results: [
          {
            ...projectedCanonical,
            kind: "canonical",
            canonical: projectedCanonical,
            resultKey: `canonical:${placeId}`,
            externalId: `canonical:${placeId}`,
          },
          {
            ...provider,
            identity: {
              ...provider.identity,
              identityConflict: !!options.conflict,
              candidates: options.competitor
                ? ambiguousCandidates
                : options.unconfirmed
                  ? [ambiguousCandidates[0]]
                  : provider.identity.candidates,
            },
          },
        ]
          .filter((row) =>
            options.providerOnly
              ? row.kind === "provider"
              : options.internalOnly
                ? row.kind === "canonical"
                : true,
          )
          .map((row) =>
            options.providerOnly && row.kind === "provider"
              ? {
                  ...row,
                  identity: { ...provider.identity, candidates: [], reviewRequired: false },
                }
              : row,
          ),
        failedAreaLabels: [],
        canonicalIncomplete: false,
        canConfirm: !options.member,
        hasMore: false,
        nextOffset: 20,
        areaOffsets: { "area-1": 20 },
        exhaustedAreaIds: ["area-1"],
        failedAreaIds: [],
        budgetUsage: { requests: 1, reservedCredits: 1, limited: false },
        observation: { requests: 1, failures: 0, providerFeatures: 2, providerMs: 1, elapsedMs: 1 },
      };
    if (options.mixedSearchPresentation && name.startsWith("searchPlaceDiscovery")) {
      // Render actual normalized OSM candidates through the live-result fixture,
      // without enabling production OSM or pretending to test live verification.
      const areas = [{ id: "area-1", label: "Teststad", searchMode: "point" as const }];
      const osmRow: osmSearch.OsmCatalogueRow = {
        osmType: "node",
        osmId: 52901,
        name: "Nudelhuset",
        amenity: "restaurant",
        shop: null,
        cuisine: "ramen",
        lat: 59.001,
        lng: 18,
        distanceM: 1000,
        nearestAreaId: "area-1",
        matchingAreaIds: ["area-1"],
        matchConceptId: "specialty:ramen",
        matchPhase: "direct",
      };
      const direct = osmSearch.osmCatalogueSuggestion(osmRow, "specialty:ramen", areas);
      const mixed = osmSearch.osmCatalogueSuggestion(
        {
          ...osmRow,
          osmId: 52902,
          name: "Blandade Bowls",
          cuisine: "noodle;ramen;poke;japanese",
          distanceM: 1300,
          lat: 59.002,
        },
        "specialty:ramen",
        areas,
      );
      const related = {
        ...osmSearch.osmCatalogueSuggestion(
          {
            ...osmRow,
            osmId: 52903,
            name: "Sushiköket",
            cuisine: "sushi",
            matchConceptId: "specialty:sushi",
          },
          "specialty:sushi",
          areas,
        ),
        searchEvidence: {
          intentId: "specialty:ramen",
          kind: "association",
          relatedId: "specialty:sushi",
        },
      };
      reply = {
        ...(reply as Record<string, unknown>),
        results: [
          {
            ...provider,
            name: "Ramenhörnet",
            category: "restaurang",
            cuisines: ["Ramen"],
            address: "",
            city: "",
            distanceKm: 1,
            identity: { ...provider.identity, candidates: [], reviewRequired: false },
          },
          direct,
          mixed,
          related,
        ],
      };
    }
    if (options.mapPaging && name.startsWith("searchPlaceDiscovery")) {
      const request = fromJSON(JSON.parse(route.request().postData()!)) as {
        data: {
          areaOffsets?: Record<string, number>;
          selectedFilter?: { id: string };
          searchPhase?: string;
          providerRequestLimit: number;
          providerCreditLimit: number;
        };
      };
      if (request.data.searchPhase !== "hints") {
        const offset = request.data.areaOffsets?.["area-1"] ?? 0;
        const filter = request.data.selectedFilter?.id ?? "all";
        mapSearchCalls.push({ filter, offset });
        if (offset > 0)
          moreBudgets.push({
            requests: request.data.providerRequestLimit,
            credits: request.data.providerCreditLimit,
          });
        if (offset === 0 && filter === options.holdInitialFilter) await firstMoreGate;
        if (options.holdFirstMore && filter.includes("pizza") && offset > 0 && !heldFirstMore) {
          heldFirstMore = true;
          await firstMoreGate;
        }
        if (options.mapFailOnce && offset > 0 && mapRefillFailures === 0) {
          mapRefillFailures += 1;
          await route.abort("failed");
          return;
        }
        const results = Array.from(
          { length: options.mapPagingExtra && offset === 0 ? 21 : 20 },
          (_, index) => {
            const id = `search-${filter}-${offset + index}`;
            return {
              ...provider,
              externalId: id,
              resultKey: `provider:geoapify:${id}`,
              name: `Matställe ${offset + index}`,
              provider: "geoapify",
              category: options.mapDense
                ? ["restaurang", "café", "bageri", "snabbmat", "pub", "matvagn"][
                    (offset + index) % 6
                  ]
                : "restaurang",
              lat: options.mapDense
                ? 59 + Math.floor((offset + index) / 14) * 0.0006 - 0.0027
                : 59 + (offset + index) * 0.00001,
              lng: options.mapDense ? 18 + ((offset + index) % 14) * 0.0009 - 0.00585 : 18,
              nearestAreaId: "area-1",
              nearestAreaLabel: "Teststad",
              matchingAreaIds: ["area-1"],
              matchingAreaLabels: ["Teststad"],
              identity: {
                providerPlaceId: id,
                providerVersion: "b".repeat(32),
                knownPlace: null,
                candidates: [],
                reviewRequired: false,
                identityConflict: false,
              },
            };
          },
        );
        reply = {
          ...(reply as Record<string, unknown>),
          results,
          hasMore: offset < (options.mapDense ? 120 : 40),
          nextOffset: offset + 20,
          areaOffsets: { "area-1": offset + 20 },
          exhaustedAreaIds: offset >= (options.mapDense ? 120 : 40) ? ["area-1"] : [],
          budgetUsage: { requests: 1, reservedCredits: 1, limited: false },
          failedAreaLabels: options.morePartialOnce && offset === 20 ? ["Teststad"] : [],
          failedAreaIds: options.morePartialOnce && offset === 20 ? ["area-1"] : [],
        };
      }
    }
    if (name.startsWith("searchPlaceNameHints")) reply = { hints: [], failedAreaLabels: [] };
    if (options.hintFixtures && name.startsWith("searchPlaceNameHints")) {
      hintSearches += 1;
      if (options.hintSearchFailsOnce && hintSearches === 1) {
        await route.abort("failed");
        return;
      }
      const request = fromJSON(JSON.parse(route.request().postData()!)) as {
        data: { includeDistant?: boolean };
      };
      const hints = [
        {
          placeId: "autocomplete-near",
          name: "Ox Lan i närheten",
          address: "Näragatan 1",
          city: "Teststad",
          lat: 59,
          lng: 18,
          nearestAreaLabel: "Teststad",
          distanceKm: 0.3,
          outsideArea: false,
        },
        {
          placeId: "autocomplete-far",
          name: options.longOutsideHint
            ? "Ox Lan Restaurang och vietnamesiskt kök vid stora torget"
            : "Ox Lan längre bort",
          address: "Bortagatan 9",
          city: "Knivsta",
          lat: 59.7,
          lng: 17.8,
          nearestAreaLabel: "Teststad",
          distanceKm: 80,
          outsideArea: true,
        },
        ...(request.data.includeDistant
          ? [
              {
                placeId: "autocomplete-international",
                name: "Ox Lan i Stuttgart",
                address: "Teststraße 1",
                city: "Stuttgart",
                lat: 48.78,
                lng: 9.18,
                nearestAreaLabel: "Teststad",
                distanceKm: 1300,
                outsideArea: true,
              },
            ]
          : []),
      ];
      reply = {
        hints,
        failedAreaLabels: options.hintPartialOnce && hintSearches === 1 ? ["Nacka"] : [],
      };
    }
    if (name.startsWith("resolvePlaceNameHint")) {
      const requested = fromJSON(JSON.parse(route.request().postData()!)) as {
        data: { placeId: string; name: string; lat: number; lng: number };
      };
      hintResolutionAttempts += 1;
      if (options.hintResolution) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
      if (options.hintResolution === "fail-once" && hintResolutionAttempts === 1) {
        await route.abort("failed");
        return;
      }
      reply = {
        kind: "provider",
        resultKey: "provider:geoapify:" + requested.data.placeId,
        externalId: requested.data.placeId,
        provider: "geoapify",
        name: requested.data.name,
        category: "restaurang",
        cuisines: [],
        address:
          requested.data.placeId === "autocomplete-international" ? "Teststraße 1" : "Näragatan 1",
        city: requested.data.placeId === "autocomplete-international" ? "Stuttgart" : "Teststad",
        area: "",
        lat: requested.data.lat,
        lng: requested.data.lng,
        identity: {
          providerPlaceId: requested.data.placeId,
          providerVersion: "a".repeat(32),
          knownPlace: null,
          candidates: [],
          reviewRequired: false,
          identityConflict: false,
        },
      };
    }
    if (name.startsWith("findNearbyPlacesForManualFallback")) {
      if (options.finalProvider === "error") {
        await route.abort("failed");
        return;
      }
      reply =
        options.finalProvider === "hit"
          ? [
              {
                ...provider,
                name: "Espresso House",
                address: "Stationsgatan 2",
                lat: 59.0105,
                identity: undefined,
              },
            ]
          : [];
    }
    if (name.startsWith("resolveProviderPlace")) {
      const payload = fromJSON(JSON.parse(route.request().postData()!)) as { data: unknown };
      confirmations.push(payload.data);
      saved = !options.stale;
      reply = options.stale
        ? {
            status: "review_required",
            candidates: ambiguousCandidates,
            providerVersion: "c".repeat(32),
            provider,
          }
        : { status: "linked", placeId };
    }
    if (name.startsWith("saveFirstSearchArea")) {
      firstSaves.push(fromJSON(route.request().postDataJSON()));
      if (options.holdFirstSave) await firstSaveGate;
      if (firstSaves.length <= (options.firstSaveChanged ?? 0)) {
        reply = { status: "changed" };
      } else {
        firstSaved = true;
        reply = { status: "saved", id: "saved-first" };
      }
    }
    if (name.startsWith("geoapifyAutocompleteLocation"))
      reply = [
        {
          label: "Stationsgatan 2",
          primaryLabel: "Stationsgatan 2",
          secondaryLabel: "Teststad",
          placeId: "verified-address-2",
          lat: 59.0105,
          lng: 18,
          city: "Teststad",
          resultType: "building",
        },
      ];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ result: reply, context: {} }),
    });
  });
  return {
    confirmations,
    firstSaves,
    manualRequests,
    getHintSearchCount: () => hintSearches,
    getMapSearchCalls: () => [...mapSearchCalls],
    getMoreBudgets: () => [...moreBudgets],
    releaseFirstMore,
    releaseFirstSave: () => releaseFirstSave(),
  };
}

test("första sökområdet sparas frivilligt med vald radie för en medlem (#507)", async ({
  page,
}) => {
  const mock = await setup(page, { member: true, emptyAreas: true, firstSaveChanged: 1 });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  await expect(dialog.getByText("Var vill ni leta?")).toBeVisible();
  await dialog.getByPlaceholder("Sök ort, område eller adress").fill("Stationsgatan");
  await dialog.getByRole("button", { name: /Stationsgatan 2\. Teststad/ }).click();
  await dialog.getByRole("button", { name: "Visa resultat", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Ändra sökradie, 1 km" }).click();
  await page.getByRole("option", { name: "3 km", exact: true }).click();
  await expect(dialog.getByRole("combobox", { name: "Ändra sökradie, 3 km" })).toBeVisible();
  expect(mock.firstSaves).toHaveLength(0);
  await dialog.getByRole("button", { name: "Ändra sökområden" }).click();
  await expect(
    dialog.getByText("Nästa gång någon i gruppen söker är Stationsgatan 2 (3 km) redan valt."),
  ).toBeVisible();
  await noOverflow(page);
  const save = dialog.getByRole("button", { name: "Spara för gruppen", exact: true });
  await save.click();
  await expect.poll(() => mock.firstSaves.length).toBe(1);
  // A provider re-check that no longer matches keeps the choice and offers a plain retry.
  await expect(
    dialog.getByText("Det gick inte att spara just nu. Försök igen – din sökning är kvar."),
  ).toBeVisible();
  await save.click();
  await expect.poll(() => mock.firstSaves.length).toBe(2);
  await expect(
    dialog.getByRole("status").filter({ hasText: "Sparat som gruppens förval" }),
  ).toBeVisible();
  await expect(save).toHaveCount(0);
  await expect(page.getByText("Sökområdet har sparats för gruppen.")).toHaveCount(0);
  expect(mock.firstSaves[1]).toMatchObject({
    data: { radius: 3, expectedRadius: 1, mode: "point", placeId: "verified-address-2" },
  });
  await expect(
    dialog.getByRole("list", { name: "Valda sökområden" }).getByRole("listitem"),
  ).toHaveCount(1);
  await noOverflow(page);
  // The confirmation only describes the saved choice: another radius hides it,
  // going back to the saved radius shows it again.
  const confirmation = dialog.getByRole("status").filter({ hasText: "Sparat som gruppens förval" });
  await pickRadius(page, dialog, "5 km");
  await expect(confirmation).toHaveCount(0);
  await pickRadius(page, dialog, "3 km");
  await expect(confirmation).toBeVisible();
});

async function openFirstAreaOffer(page: Page) {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  await dialog.getByPlaceholder("Sök ort, område eller adress").fill("Stationsgatan");
  await dialog.getByRole("button", { name: /Stationsgatan 2\. Teststad/ }).click();
  await dialog.getByRole("button", { name: "Visa resultat", exact: true }).click();
  await dialog.getByRole("button", { name: "Ändra sökområden" }).click();
  return dialog;
}

async function pickRadius(page: Page, dialog: Locator, radius: string) {
  await dialog
    .getByRole("combobox", { name: /sökradie|Avstånd runt/i })
    .first()
    .click();
  await page.getByRole("option", { name: radius, exact: true }).click();
}

test("två changed i följd ber om nytt platsval och behåller sökningen (#507)", async ({ page }) => {
  const mock = await setup(page, { member: true, emptyAreas: true, firstSaveChanged: 2 });
  const dialog = await openFirstAreaOffer(page);
  const save = dialog.getByRole("button", { name: "Spara för gruppen", exact: true });
  await save.click();
  await expect(
    dialog.getByText("Det gick inte att spara just nu. Försök igen – din sökning är kvar."),
  ).toBeVisible();
  await save.click();
  await expect.poll(() => mock.firstSaves.length).toBe(2);
  await expect(
    dialog.getByText("Platsen kunde inte bekräftas. Välj den igen i sökfältet och spara sedan."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("list", { name: "Valda sökområden" }).getByRole("listitem"),
  ).toHaveCount(1);
  await noOverflow(page);
});

test("ändrat val under sparandet ger tillfällig bekräftelse (#507)", async ({ page }) => {
  const mock = await setup(page, { member: true, emptyAreas: true, holdFirstSave: true });
  const dialog = await openFirstAreaOffer(page);
  await dialog.getByRole("button", { name: "Spara för gruppen", exact: true }).click();
  await expect.poll(() => mock.firstSaves.length).toBe(1);
  await pickRadius(page, dialog, "5 km");
  mock.releaseFirstSave();
  await expect(page.getByText("Sökområdet har sparats för gruppen.")).toBeVisible();
  const confirmation = dialog.getByRole("status").filter({ hasText: "Sparat som gruppens förval" });
  await expect(confirmation).toHaveCount(0);
  expect(mock.firstSaves[0]).toMatchObject({ data: { radius: 1 } });
  await pickRadius(page, dialog, "1 km");
  await expect(confirmation).toBeVisible();
});

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(1);
}

for (const width of [360, 1280]) {
  const title = `blandade sökträffar vid ${width}px (#529)`;
  test(title, async ({ page }) => {
    await setup(page, { mixedSearchPresentation: true });
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/matstallen");
    await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
    const search = page.getByRole("dialog", { name: "Lägg till matställe" });
    await search.getByRole("combobox", { name: "Sök matställen" }).fill("Ramen");
    await search.getByRole("option", { name: /Ramen.*Visa matställen/ }).click();
    const row = (name: string) => {
      return search.getByRole("button", { name: `Visa information om ${name}`, exact: true });
    };
    const direct = row("Nudelhuset");
    const geo = row("Ramenhörnet");
    const mixed = row("Blandade Bowls");
    const related = row("Sushiköket");
    await expect(direct).toBeVisible();
    await expect(geo).toBeVisible();
    await expect(mixed).toContainText("Restaurang · Ramen, Bowl, Japanskt");
    await expect(direct).toContainText("🍜");
    await expect(direct).toContainText("Restaurang · Ramen");
    await expect(geo).toContainText("🍜");
    await expect(direct.getByText("~1 km", { exact: true })).toBeVisible();
    await expect(mixed.getByText("~1,3 km", { exact: true })).toBeVisible();
    await expect(search).not.toContainText(/Direkt taggat|inte verifierad meny|noodle|japanese/);
    await expect(direct).not.toContainText("Kan passa din sökning");
    await expect(geo).not.toContainText("Kan passa din sökning");
    await expect(related).toContainText("Kan passa din sökning");
    const directBounds = await direct.boundingBox();
    const geoBounds = await geo.boundingBox();
    expect(directBounds).not.toBeNull();
    expect(geoBounds).not.toBeNull();
    expect(Math.abs(directBounds!.height - geoBounds!.height)).toBeLessThanOrEqual(2);
    await noOverflow(page);
    await page.screenshot({ path: `visual-review/hybrid-presentation-529-${width}.png` });
    // This local fixture selects the candidate, but cannot enable real OSM addition.
    await direct.click();
    if (width === 360) {
      await search.getByRole("button", { name: "Karta", exact: true }).click();
    }
    const map = search.getByRole("region", {
      name: "Karta över sökresultat och valda sökområden",
      exact: true,
    });
    await expect(map).toHaveAttribute("data-map-ready", "true");
    await expect(map.getByText("Nudelhuset", { exact: true })).toBeVisible();
    await expect(map.getByText("Ramen", { exact: true })).toBeVisible();
    await expect(map).not.toContainText(/Direkt taggat|inte verifierad meny/);
    if (width === 360) {
      await search.getByRole("button", { name: "Lista", exact: true }).click();
    }
    await expect(direct).toBeVisible();
    await noOverflow(page);
  });
}

test("entydig träff visas en gång och admin bekräftar via vanligt tillägg", async ({
  page,
}, info) => {
  const mocked = await setup(page);
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).fill("Astrom");
  const internalOption = search.getByRole("option").filter({ hasText: canonical.name });
  const resultsGroup = search.getByRole("group", { name: "Matställen", exact: true });
  await expect(resultsGroup).toBeVisible();
  await expect(resultsGroup.getByText("Finns i Matrundan", { exact: true })).toHaveCount(0);
  await expect(internalOption).toContainText("Skolvägen 3, Stockholm");
  await expect(internalOption).not.toContainText("Skolvägen 3, Stockholm · Stockholm");
  await expect(internalOption.getByText("Finns i Matrundan", { exact: true })).toHaveCount(0);
  const suggestionList = search.getByRole("listbox", {
    name: "Förslag på kök, typer och matställen",
    exact: true,
  });
  await expect(
    suggestionList.getByText("Hittar du inte rätt ställe?", { exact: true }),
  ).toHaveCount(0);
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).press("Escape");
  const row = search.getByRole("button", {
    name: `Visa information om ${canonical.name}`,
    exact: true,
  });
  await expect(row).toHaveCount(1);
  await expect(search.getByRole("heading", { name: "Finns i Matrundan", exact: true })).toHaveCount(
    0,
  );
  await expect(row.getByText("Finns i Matrundan", { exact: true })).toHaveCount(0);
  await expect(search.getByRole("button", { name: "Granska matchning", exact: true })).toHaveCount(
    0,
  );
  await row.click();
  const add = page.getByRole("dialog", { name: "Lägg till i gruppen", exact: true });
  await expect(search.getByRole("button", { name: "Återställ", exact: true })).toHaveCount(0);
  await expect(add.getByText("Förslag från Matrundan", { exact: true })).toBeVisible();
  await expect(add.locator('[data-matrundan-brand="mark"]')).toBeVisible();
  await expect(add.getByText("Skolvägen 3, Stockholm", { exact: true })).toBeVisible();
  await expect(add).not.toContainText("Skolvägen 3, Stockholm · Stockholm");
  await expect(add.getByText(/bekräftas också att kartträffen hör hit/)).toBeVisible();
  await noOverflow(page);
  await expect(add).toHaveCSS("opacity", "1");
  await page.screenshot({ path: `visual-review/issue-389-canonical-${info.project.name}.png` });
  await add.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();
  await expect(search.getByRole("combobox", { name: "Sök matställen", exact: true })).toHaveValue(
    "Astrom",
  );
  await row.click();
  await add.getByRole("button", { name: "Lägg till i gruppen", exact: true }).click();
  await expect(add).toBeHidden();
  expect(mocked.confirmations).toEqual([
    expect.objectContaining({
      groupId: group,
      providerPlaceId: "389-map",
      choice: "link",
      placeId,
      providerVersion: "b".repeat(32),
      decisions: [{ placeId, version: "a".repeat(32) }],
    }),
  ]);
});

test("arkiverad relation i målgruppen visas som återställning", async ({ page }) => {
  await setup(page, { archived: true, internalOnly: true });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).fill("Astrom");
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).press("Escape");
  await search.getByRole("button", { name: "Återställ", exact: true }).click();
  const restore = page.getByRole("dialog", { name: "Återställ i gruppen", exact: true });
  await expect(
    restore.getByRole("button", { name: "Återställ i gruppen", exact: true }),
  ).toBeVisible();
  await expect(restore.getByText("Skolvägen 3, Stockholm", { exact: true })).toBeVisible();
});

test("befintligt ställe visas bara som redan i gruppen", async ({ page }) => {
  await setup(page, { active: true, internalOnly: true });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  const query = search.getByRole("combobox", { name: "Sök matställen", exact: true });
  await query.fill("Astrom");

  // Focused mobile search can show existing places as navigation suggestions,
  // but they must never be offered as a new group addition.
  const suggestions = search.getByRole("listbox", {
    name: "Förslag på kök, typer och matställen",
    exact: true,
  });
  await expect(suggestions).toBeVisible();
  await expect(suggestions.getByRole("group", { name: "Matställen", exact: true })).toBeVisible();
  await search.getByRole("button", { name: "Tillbaka till resultaten" }).click();
  await expect(suggestions).toHaveCount(0);
  await expect(
    search.getByRole("button", { name: "Redan i gruppen (1)", exact: true }),
  ).toBeVisible();

  await query.press("Escape");
  await expect(search.getByText("Visar 0 träffar", { exact: true })).toHaveCount(0);
  await expect(search.getByText("Ställen att lägga till", { exact: true })).toHaveCount(0);
  await expect(
    search.getByText("Inga nya ställen i den här sökningen.", { exact: true }),
  ).toHaveCount(0);
  await noOverflow(page);
});

test("medlem återanvänder entydigt ställe i normalflödet utan global koppling", async ({
  page,
}) => {
  const mocked = await setup(page, { member: true });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).fill("Astrom");
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).press("Escape");
  await search
    .getByRole("button", { name: `Visa information om ${canonical.name}`, exact: true })
    .click();
  const add = page.getByRole("dialog", { name: "Lägg till i gruppen", exact: true });
  await expect(add.getByText(/bekräftas också/)).toHaveCount(0);
  await add.getByRole("button", { name: "Lägg till i gruppen", exact: true }).click();
  await expect(add).toBeHidden();
  expect(mocked.confirmations).toEqual([]);
});

test("motstridiga kartidentiteter stoppar både koppling och nytt skapande", async ({ page }) => {
  const mocked = await setup(page, { conflict: true });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).fill("Astrom");
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).press("Escape");
  await search
    .getByRole("button", { name: "Granska matchning", exact: true })
    .filter({ visible: true })
    .click();
  const review = page.getByRole("dialog", { name: "Är det samma ställe?", exact: true });
  await expect(review.getByRole("alert")).toHaveText(
    "Kartkällorna pekar på olika ställen. Ingen ändring kan sparas här.",
  );
  await expect(
    review.getByRole("button", { name: "Ja, använd stället som redan finns", exact: true }),
  ).toBeDisabled();
  await expect(
    review.getByRole("button", {
      name: "Nej, det är ett annat ställe",
      exact: true,
    }),
  ).toBeDisabled();
  await review.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();
  await expect(search.getByRole("combobox", { name: "Sök matställen", exact: true })).toHaveValue(
    "Astrom",
  );
  expect(mocked.confirmations).toEqual([]);
});

for (const scenario of ["competing", "hidden", "stale"] as const) {
  test(`${scenario}: admin återanvänder utan att koppla en osäker kartkälla`, async ({
    page,
  }, info) => {
    const mocked = await setup(page, {
      competitor: scenario === "competing",
      unconfirmed: scenario === "hidden",
      stale: scenario === "stale",
    });
    await page.goto("/matstallen");
    await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
    const search = page.getByRole("dialog", { name: "Lägg till matställe" });
    await search.getByRole("combobox", { name: "Sök matställen", exact: true }).fill("Astrom");
    await search.getByRole("combobox", { name: "Sök matställen", exact: true }).press("Escape");
    await search
      .getByRole("button", {
        name: scenario === "stale" ? `Visa information om ${canonical.name}` : "Granska matchning",
        exact: true,
      })
      .filter({ visible: true })
      .click();
    const review = page.getByRole("dialog", { name: "Är det samma ställe?", exact: true });
    if (scenario === "stale") {
      await page
        .getByRole("dialog", { name: "Lägg till i gruppen", exact: true })
        .getByRole("button", { name: "Lägg till i gruppen", exact: true })
        .click();
      await expect(review.getByText("Åströms annex", { exact: true })).toBeVisible();
    }

    await review.getByRole("radio", { name: `Välj ${canonical.name}`, exact: true }).click();
    if (scenario === "competing") {
      await review
        .getByRole("radio", { name: `Välj ${canonical.name}`, exact: true })
        .press("ArrowDown");
      await expect(
        review.getByRole("radio", { name: "Välj Åströms annex", exact: true }),
      ).toBeChecked();
      await review.getByRole("radio", { name: "Välj Åströms annex", exact: true }).press("ArrowUp");
      await expect(
        review.getByRole("radio", { name: `Välj ${canonical.name}`, exact: true }),
      ).toBeChecked();
    }
    await expect(
      review.getByText("Stället används utan att kartkällan kopplas.", { exact: true }).first(),
    ).toBeVisible();
    await expect(review).toHaveCSS("opacity", "1");
    await noOverflow(page);
    await page.screenshot({ path: `visual-review/issue-389-${scenario}-${info.project.name}.png` });
    await review
      .getByRole("button", { name: "Ja, använd stället som redan finns", exact: true })
      .first()
      .click();
    await expect(review).toBeHidden();
    expect(mocked.confirmations).toHaveLength(scenario === "stale" ? 1 : 0);
    await search.getByRole("button", { name: "Klar", exact: true }).click();
    await expect(page.getByRole("link", { name: new RegExp(canonical.name) })).toHaveAttribute(
      "href",
      `/matstallen/${placeId}`,
    );
  });
}

test("manuell kedjefilial behåller annan adress nära ett kartställe", async ({ page }) => {
  const mocked = await setup(page, { manual: true });
  await page.goto("/matstallen");
  await expect(
    page.locator('a[href="/matstallen/38920000-0000-4000-8000-000000000010"]'),
  ).toBeVisible();
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search
    .getByRole("button", { name: "Lägg till ett ställe som saknas", exact: true })
    .click();
  await page.locator("#manual-name").fill("Espresso House");
  await page.locator("#manual-location").fill("Stationsgatan 2");
  await page.getByRole("option").filter({ hasText: "Stationsgatan 2" }).getByRole("button").click();
  await page.getByRole("button", { name: "Lägg till i gruppen", exact: true }).click();
  await expect(search).toBeHidden();
  expect(mocked.manualRequests).toEqual([
    expect.objectContaining({
      _data: expect.objectContaining({
        name: "Espresso House",
        address: "Stationsgatan 2",
        city: "Teststad",
        lat: 59.0105,
        lng: 18,
      }),
    }),
  ]);
  await expect(page.locator(`a[href="/matstallen/${placeId}"]`)).toHaveAttribute(
    "aria-label",
    "Espresso House",
  );
  await expect(
    page.locator('a[href="/matstallen/38920000-0000-4000-8000-000000000010"]'),
  ).toBeVisible();
});

for (const kind of ["provider", "internal"] as const) {
  test(`${kind}: neutral sökträff utan historiskt besök fungerar ensam`, async ({ page }, info) => {
    await setup(page, { providerOnly: kind === "provider", internalOnly: kind === "internal" });
    await page.goto("/matstallen");
    await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
    const search = page.getByRole("dialog", { name: "Lägg till matställe" });
    await search.getByRole("combobox", { name: "Sök matställen", exact: true }).fill("Astrom");
    if (kind === "internal")
      await expect(search.getByRole("group", { name: "Matställen", exact: true })).toBeVisible();
    await search.getByRole("combobox", { name: "Sök matställen", exact: true }).press("Escape");
    await expect(
      search.getByRole("button", {
        name: `Visa information om ${kind === "provider" ? provider.name : canonical.name}`,
        exact: true,
      }),
    ).toHaveCount(1);
    await expect(search).not.toContainText(/SECRET|besök i andra|antal grupper|skapad av/);
    await noOverflow(page);
    await page.screenshot({
      path: `visual-review/issue-389-${kind}-search-${info.project.name}.png`,
    });
  });
}

for (const outcome of ["hit", "none", "error", "internal"] as const) {
  test(`manuell sista kartkontroll: ${outcome} behåller ett säkert alternativ`, async ({
    page,
  }, info) => {
    const mocked = await setup(page, {
      manual: true,
      finalProvider: outcome === "internal" ? "hit" : outcome,
      internalManual: outcome === "internal",
    });
    await page.goto("/matstallen");
    await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
    await page
      .getByRole("button", { name: "Lägg till ett ställe som saknas", exact: true })
      .click();
    const manual = page.getByRole("dialog", { name: "Lägg till manuellt", exact: true });
    await page.locator("#manual-name").fill("Espresso House");
    await page.locator("#manual-location").fill("Stationsgatan 2");
    await page
      .getByRole("option")
      .filter({ hasText: "Stationsgatan 2" })
      .getByRole("button")
      .click();
    await manual.getByRole("button", { name: "Lägg till i gruppen", exact: true }).click();
    if (outcome === "hit" || outcome === "internal") {
      await expect(
        manual.getByText("Hittat nära adressen i kartan", { exact: true }),
      ).toBeVisible();
      expect(mocked.manualRequests).toHaveLength(0);
      await noOverflow(page);
      await page.screenshot({
        path: `visual-review/issue-389-manual-provider-${info.project.name}.png`,
      });
      await manual.getByRole("button", { name: "Använd det här stället", exact: true }).click();
      const add = page.getByRole("dialog", { name: "Lägg till i gruppen", exact: true });
      await add.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();
      await expect(page.locator("#manual-name")).toHaveValue("Espresso House");
      await expect(page.locator("#manual-location")).toHaveValue("Stationsgatan 2");
    } else {
      await expect(manual).toBeHidden();
      expect(mocked.manualRequests).toHaveLength(1);
    }
  });
}

test("kartpunkt väljer bottenkort innan explicit tillägg öppnar dialog", async ({ page }, info) => {
  await setup(page, { providerOnly: true });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).fill("Astrom");
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).press("Escape");
  await expect(search.getByRole("link", { name: "Geoapify", exact: true })).toHaveAttribute(
    "href",
    "https://www.geoapify.com/",
  );
  await expect(search.getByRole("link", { name: "OpenStreetMap-bidragsgivare" })).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  const toggle = search.getByRole("button", { name: "Karta", exact: true });
  if ((page.viewportSize()?.width ?? 360) < 1024) await toggle.click();
  const map = search.getByRole("region", {
    name: "Karta över sökresultat och valda sökområden",
    exact: true,
  });
  await expect(map).toHaveAttribute("data-map-ready", "true");
  await expect(map.getByRole("button", { name: "Lägg till", exact: true })).toHaveCount(0);
  const canvas = map.locator("canvas");
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error("Kartan saknar canvas");
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 - 12 } });
  await expect(page.getByRole("dialog", { name: "Lägg till i gruppen", exact: true })).toHaveCount(
    0,
  );
  const action = map.getByRole("button", { name: "Lägg till", exact: true });
  await expect(action).toBeVisible();
  await expect(map.getByText(provider.name, { exact: true })).toBeVisible();
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 - 12 } });
  await expect(search).toBeVisible();
  if ((page.viewportSize()?.width ?? 360) < 1024) {
    await search.getByRole("button", { name: "Lista", exact: true }).click();
    await expect(
      search.getByRole("button", { name: `Visa information om ${provider.name}` }),
    ).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    await expect(map).toHaveAttribute("data-map-ready", "true");
    await expect(action).toBeVisible();
  }
  await noOverflow(page);
  await page.screenshot({ path: `visual-review/issue-389-map-selected-${info.project.name}.png` });
  await action.click();
  const detail = page.getByRole("dialog", { name: "Lägg till i gruppen", exact: true });
  await expect(detail).toBeVisible();
  await expect(detail.getByRole("link", { name: "Geoapify", exact: true })).toBeVisible();
  await expect(detail.getByRole("link", { name: "OpenStreetMap-bidragsgivare" })).toBeVisible();
  await noOverflow(page);
});

test("demo använder samma lugna söksemantik utan externa skrivningar", async ({ page }, info) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && /\/rest\/v1\/|\/_serverFn\//.test(request.url()))
      writes.push(request.url());
  });
  await page.goto("/matstallen?demo=1");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search
    .getByRole("combobox", { name: "Sök matställen", exact: true })
    .fill("Månbackens Matrum");
  await search.getByRole("combobox", { name: "Sök matställen", exact: true }).press("Escape");
  await expect(search.getByRole("heading", { name: "Finns i Matrundan", exact: true })).toHaveCount(
    0,
  );
  await search
    .getByRole("button", { name: "Visa information om Månbackens Matrum", exact: true })
    .click();
  const add = page.getByRole("dialog", { name: "Lägg till i gruppen", exact: true });
  await expect(add.getByText("Månbacken 106 · Göteborg", { exact: true })).toBeVisible();
  await expect(add).toHaveCSS("opacity", "1");
  await noOverflow(page);
  await page.screenshot({ path: `visual-review/issue-389-demo-${info.project.name}.png` });
  await add.getByRole("button", { name: "Lägg till i gruppen", exact: true }).click();
  await expect(add).toBeHidden();
  expect(writes).toEqual([]);
});

test("namnförslag grupperas utan duplicerad provider-copy vid 360 px (#465)", async ({
  page,
}, info) => {
  await setup(page, { hintFixtures: true });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  await input.fill("Ox Lan");

  const list = dialog.getByRole("listbox", { name: "Förslag på kök, typer och matställen" });
  const nearby = list.getByRole("group", { name: "Matställen", exact: true });
  const outside = list.getByRole("group", { name: "Utanför sökradien", exact: true });
  await expect(nearby.getByText("Ox Lan i närheten")).toBeVisible();
  await expect(outside.getByText("Ox Lan längre bort")).toBeVisible();
  await expect(outside.getByText("Bortagatan 9 · Knivsta")).toBeVisible();
  await expect(list.getByRole("group", { name: "Förslag på matställen" })).toHaveCount(0);
  await expect(list.getByText("utanför vald radie")).toHaveCount(0);
  const listRect = await list.boundingBox();
  const outsideRect = await outside.getByRole("option").boundingBox();
  expect(listRect).not.toBeNull();
  expect(outsideRect).not.toBeNull();
  if (listRect && outsideRect) {
    expect(outsideRect.y).toBeGreaterThanOrEqual(listRect.y - 1);
    expect(outsideRect.y + outsideRect.height).toBeLessThanOrEqual(
      listRect.y + listRect.height + 1,
    );
  }
  await noOverflow(page);

  const { mkdir } = await import("node:fs/promises");
  await mkdir("visual-review", { recursive: true });
  await page.screenshot({
    path: `visual-review/issue-465-area-groups-${info.project.name}.png`,
    fullPage: false,
  });
});

test("kompakta namnförslag bevarar ort och radie utan extra normalradhöjd (#510)", async ({
  page,
}) => {
  await setup(page, { hintFixtures: true });
  await page.setViewportSize({ width: 360, height: 420 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  await dialog.getByRole("combobox", { name: "Sök matställen" }).fill("Ox Lan");
  await expect(dialog).toHaveAttribute("data-compact-search", "true");
  const list = dialog.getByRole("listbox");
  const near = list
    .getByRole("group", { name: "Matställen", exact: true })
    .getByRole("option")
    .filter({ has: page.getByText("Ox Lan i närheten", { exact: true }) });
  const far = list.getByRole("group", { name: "Utanför sökradien" }).getByRole("option");
  const name = far.getByText("Ox Lan längre bort", { exact: true });
  const label = far.getByText("Utanför radien", { exact: true });
  await expect(name).toBeVisible();
  await expect(label).toBeVisible();
  await expect(far.getByText("Bortagatan 9 · Knivsta", { exact: true })).toBeVisible();
  const [nearBox, farBox, nameBox, labelBox] = await Promise.all([
    near.boundingBox(),
    far.boundingBox(),
    name.boundingBox(),
    label.boundingBox(),
  ]);
  expect(Math.abs(nearBox!.height - farBox!.height)).toBeLessThanOrEqual(2);
  expect(Math.abs(nameBox!.y - labelBox!.y)).toBeLessThan(8);
  await noOverflow(page);
  await page.screenshot({ path: "visual-review/issue-510-outside-compact.png" });

  await page.setViewportSize({ width: 360, height: 690 });
  await expect(dialog).toHaveAttribute("data-compact-search", "false");
  await expect(label).toBeHidden();
  await expect(list.getByText("Utanför sökradien", { exact: true })).toBeVisible();
});

test("långt namn utanför radien får växa utan att dölja platsinformation (#510)", async ({
  page,
}) => {
  await setup(page, { hintFixtures: true, longOutsideHint: true });
  await page.setViewportSize({ width: 360, height: 420 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  await dialog.getByRole("combobox", { name: "Sök matställen" }).fill("Ox Lan");
  const far = dialog.getByRole("group", { name: "Utanför sökradien" }).getByRole("option");
  await expect(far.getByText("Utanför radien", { exact: true })).toBeVisible();
  await expect(
    far.getByText("Ox Lan Restaurang och vietnamesiskt kök vid stora torget", { exact: true }),
  ).toBeVisible();
  await expect(far.getByText("Bortagatan 9 · Knivsta", { exact: true })).toBeVisible();
  await far.scrollIntoViewIfNeeded();
  expect(
    await far.evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBeLessThanOrEqual(1);
  await noOverflow(page);
  await page.screenshot({ path: "visual-review/issue-510-outside-long-name.png" });
});

test("Sök längre bort kräver eget val och går att återställa vid 360 px (#465)", async ({
  page,
}) => {
  await setup(page, { hintFixtures: true, providerOnly: true });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  const list = dialog.getByRole("listbox", { name: "Förslag på kök, typer och matställen" });
  await input.fill("Ox Lan");
  await expect(list.getByText("Ox Lan längre bort")).toBeVisible();
  await expect(list.getByText("Ox Lan i Stuttgart")).toHaveCount(0);
  const fs = await import("node:fs/promises");
  await fs.mkdir("visual-review", { recursive: true });
  await list.getByRole("button", { name: "Sök längre bort" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "visual-review/issue-465-autocomplete-near-360.png" });

  await list.getByRole("button", { name: "Sök längre bort" }).click();
  await expect(list.getByText("Ox Lan i Stuttgart")).toBeVisible();
  await expect(list.getByRole("button", { name: "Visa närmare förslag" })).toBeVisible();
  await page.screenshot({ path: "visual-review/issue-465-autocomplete-distant-360.png" });
  await noOverflow(page);

  await list.getByRole("button", { name: "Visa närmare förslag" }).click();
  await expect(list.getByText("Ox Lan i Stuttgart")).toHaveCount(0);
  await expect(list.getByRole("button", { name: "Sök längre bort" })).toBeVisible();

  await list.getByRole("button", { name: "Sök längre bort" }).click();
  await expect(list.getByText("Ox Lan i Stuttgart")).toBeVisible();
  await input.fill("Pelikan");
  await expect(list.getByRole("button", { name: "Sök längre bort" })).toBeVisible();
  await expect(list.getByText("Ox Lan i Stuttgart")).toHaveCount(0);
  await noOverflow(page);
});

// Test-only access to the actual MapLibre instance, not a selection/action callback.
// The test subsequently uses real pointer coordinates from rendered features.
async function captureDiscoveryMap(page: Page) {
  await page.evaluate(async () => {
    const modulePath = "/src/lib/matrundan/maplibre-client.ts";
    const { waitForMapLibre } = (await import(modulePath)) as {
      waitForMapLibre: () => Promise<typeof import("maplibre-gl")>;
    };
    const { Map } = await waitForMapLibre();
    const original = Map.prototype.addSource;
    Map.prototype.addSource = function (id, source) {
      if (id === "multi-area-items") {
        const state = window as Window & { discoveryMaps?: MapLibreMap[] };
        (state.discoveryMaps ??= []).push(this);
      }
      return original.call(this, id, source);
    };
  });
}

async function discoveryTargets(page: Page, clusters: boolean) {
  return page.evaluate((clusters) => {
    // Both responsive layouts mount a map; only the currently visible canvas is actionable.
    const map = (window as Window & { discoveryMaps?: MapLibreMap[] }).discoveryMaps?.find(
      (candidate) => {
        const canvas = candidate.getCanvas();
        return canvas.isConnected && canvas.clientWidth > 0 && canvas.clientHeight > 0;
      },
    );
    if (!map || map.isMoving() || !map.getLayer("multi-area-points")) return [];
    const layer = clusters ? "multi-area-clusters" : "multi-area-points";
    const canvas = map.getCanvas();
    const rect = canvas.getBoundingClientRect();
    const targets: Array<{ name: string; x: number; y: number }> = [];
    for (const feature of map.queryRenderedFeatures(undefined, { layers: [layer] })) {
      if (feature.geometry.type !== "Point") continue;
      const [lng, lat] = feature.geometry.coordinates;
      const point = map.project([lng, lat]);
      const x = rect.left + point.x;
      const y = rect.top + point.y;
      if (
        point.y < 15 ||
        point.y > rect.height - 15 ||
        point.x < 15 ||
        point.x > rect.width - 15 ||
        document.elementFromPoint(x, y) !== canvas
      )
        continue;
      const top = map.queryRenderedFeatures(point, { layers: [layer] })[0];
      if (!top || top.properties.id !== feature.properties.id) continue;
      const name = String(feature.properties.name ?? "");
      if (!clusters && targets.some((target) => target.name === name)) continue;
      targets.push({ name, x, y });
    }
    return targets.sort((a, b) => a.y - b.y);
  }, clusters);
}

test("täta sökträffar behåller listans kandidater och kräver en uttrycklig karthandling (#470)", async ({
  page,
}, testInfo) => {
  await setup(page, { mapPaging: true, mapDense: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen");
  await captureDiscoveryMap(page);
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("button", { name: "Karta", exact: true }).click();
  const map = search.getByRole("region", { name: "Karta över sökresultat och valda sökområden" });
  await expect(map).toHaveAttribute("data-map-ready", "true");
  await expect(search.getByText("Visar 100 ställen på kartan")).toBeVisible();
  await expect(map.getByRole("button", { name: "Lägg till", exact: true })).toHaveCount(0);

  const more = search.getByRole("button", { name: "Visa fler", exact: true });
  for (let i = 0; i < 5; i++) {
    await expect(more).toBeEnabled();
    await more.click();
  }
  await expect(search.getByText("Visar 120 ställen på kartan")).toBeVisible();
  await map.scrollIntoViewIfNeeded();
  const tap = async ({ x, y }: { x: number; y: number }) => {
    if (testInfo.project.use.hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  const zoom = () =>
    page.evaluate(
      () =>
        (window as Window & { discoveryMaps?: MapLibreMap[] }).discoveryMaps
          ?.find((candidate) => {
            const canvas = candidate.getCanvas();
            return canvas.isConnected && canvas.clientWidth > 0 && canvas.clientHeight > 0;
          })
          ?.getZoom() ?? 0,
    );
  await expect.poll(async () => (await discoveryTargets(page, true)).length).toBeGreaterThan(0);
  const initialZoom = await zoom();
  await tap((await discoveryTargets(page, true))[0]);
  await expect.poll(zoom).toBeGreaterThan(initialZoom);
  await expect(page.getByRole("dialog", { name: "Lägg till i gruppen" })).toHaveCount(0);
  await expect(map.getByRole("button", { name: "Lägg till", exact: true })).toHaveCount(0);

  // Zoom until there are independently selectable symbols in the viewport.
  for (let i = 0; i < 4; i++) {
    if ((await discoveryTargets(page, false)).length >= 2) break;
    const before = await zoom();
    await map.getByRole("button", { name: "Zooma in kartan" }).click();
    await expect.poll(zoom).toBeGreaterThan(before);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as Window & { discoveryMaps?: MapLibreMap[] }).discoveryMaps?.some(
              (candidate) => candidate.getCanvas().clientWidth > 0 && candidate.isMoving(),
            ) ?? false,
        ),
      )
      .toBe(false);
  }
  await expect
    .poll(async () => (await discoveryTargets(page, false)).length)
    .toBeGreaterThanOrEqual(2);
  const [first] = await discoveryTargets(page, false);
  await tap(first);
  await expect(map.getByText(first.name, { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Lägg till i gruppen" })).toHaveCount(0);
  await expect
    .poll(async () =>
      (await discoveryTargets(page, false)).some((target) => target.name === first.name),
    )
    .toBe(true);
  await tap((await discoveryTargets(page, false)).find((target) => target.name === first.name)!);
  await expect(map.getByText(first.name, { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Lägg till i gruppen" })).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await discoveryTargets(page, false)).filter((target) => target.name !== first.name).length,
    )
    .toBeGreaterThan(0);
  const second = (await discoveryTargets(page, false)).find(
    (target) => target.name !== first.name,
  )!;
  await tap(second);
  await expect(map.getByText(second.name, { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Lägg till i gruppen" })).toHaveCount(0);
  await noOverflow(page);
  await testInfo.attach("kartmarkörer-470", {
    body: await map.screenshot(),
    contentType: "image/png",
  });

  await map.getByRole("button", { name: "Lägg till", exact: true }).click();
  const details = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await expect(details).toBeVisible();
  await expect(details.getByText(second.name, { exact: true })).toBeVisible();
});

test("resultaträkningen skiljer kända fler träffar från möjliga nästa sidor (#491)", async ({
  page,
}) => {
  await setup(page, { mapPaging: true });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await expect(search.getByText("Visar 20 träffar hittills")).toBeVisible();
  await expect(search.getByRole("button", { name: "Visa fler", exact: true })).toBeVisible();
  await noOverflow(page);
});

test("20+ visas först när en ytterligare handlingsbar träff finns i bufferten (#491)", async ({
  page,
}) => {
  await setup(page, { mapPaging: true, mapPagingExtra: true });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await expect(search.getByText("Visar 20+ träffar i listan")).toBeVisible();
  await search.getByRole("button", { name: "Visa fler", exact: true }).click();
  await expect(search.getByText("Visar 40 träffar hittills")).toBeVisible();
  await noOverflow(page);
});

test("valt kök fylls på genom Visa fler och borttaget filter får egen kartström (#512)", async ({
  page,
}) => {
  const mocked = await setup(page, { mapPaging: true });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen" }).fill("Pizz");
  await search.getByRole("listbox").getByRole("option").filter({ hasText: "Pizza" }).click();
  await expect(search.getByRole("button", { name: "Ta bort filtret Pizza" })).toBeVisible();
  await search.getByRole("button", { name: "Karta", exact: true }).click();
  const pizzaRefilled = () =>
    mocked.getMapSearchCalls().some((call) => call.filter !== "all" && call.offset > 0);
  // A selected concept never scans another metadata page merely because the map opens.
  const more = search.getByRole("button", { name: "Visa fler", exact: true });
  await expect(more).toBeVisible();
  await page.waitForTimeout(600);
  expect(pizzaRefilled()).toBe(false);
  await more.click();
  await expect.poll(pizzaRefilled).toBe(true);

  const beforeClear = mocked.getMapSearchCalls().length;
  await search.getByRole("button", { name: "Ta bort filtret Pizza" }).click();
  const allRefilled = () =>
    mocked
      .getMapSearchCalls()
      .slice(beforeClear)
      .some((call) => call.filter === "all" && call.offset > 0);
  await expect.poll(allRefilled).toBe(true);
  await noOverflow(page);
});

test("Visa fler använder 5/20 och visar samt rensar partiellt områdesfel (#515)", async ({
  page,
}) => {
  const mocked = await setup(page, { mapPaging: true, morePartialOnce: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen" }).fill("Sushi");
  await search.getByRole("listbox").getByRole("option").filter({ hasText: "Sushi" }).click();
  const more = search.getByRole("button", { name: "Visa fler", exact: true });
  await more.click();
  const warning = search.getByText("Kunde inte söka klart i alla valda områden.");
  await expect(
    search.getByRole("button", { name: "Visa information om Matställe 0", exact: true }),
  ).toBeVisible();
  await expect(warning).toBeVisible();
  expect(mocked.getMoreBudgets().at(-1)).toEqual({ requests: 5, credits: 20 });
  await noOverflow(page);
  await warning.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "visual-review/search-more-partial-515.png", fullPage: true });
  await search.getByRole("button", { name: "Försök hämta fler igen", exact: true }).click();
  await expect(warning).toHaveCount(0);
  await expect(
    search.getByRole("button", { name: "Visa information om Matställe 59", exact: true }),
  ).toBeVisible();
  expect(mocked.getMoreBudgets()).toHaveLength(2);
});

test("väntestatus byter text på samma plats och rensas för ett nytt filter (#528)", async ({
  page,
}) => {
  const mocked = await setup(page, { mapPaging: true, holdInitialFilter: "specialty:ramen" });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = search.getByRole("combobox", { name: "Sök matställen" });
  const results = search.getByTestId("place-discovery-results");
  await input.fill("Ramen");
  await search.getByRole("option", { name: /Ramen.*Visa matställen/ }).click();
  const status = results.getByRole("status").filter({ hasText: "Söker…" });
  await expect(status).toBeVisible();
  const before = await status.boundingBox();
  const slow = results.getByRole("status").filter({ hasText: "Sökningen tar lite längre tid" });
  await expect(slow).toBeVisible();
  expect(await slow.boundingBox()).toEqual(before);
  await noOverflow(page);

  await input.fill("Sushi");
  await search.getByRole("option", { name: /Sushi.*Visa matställen/ }).click();
  await expect(slow).toHaveCount(0);
  await expect(
    results.getByRole("button", { name: "Visa information om Matställe 0", exact: true }),
  ).toBeVisible();
  mocked.releaseFirstMore();
  await expect(search.getByRole("button", { name: "Ta bort filtret Sushi" })).toBeVisible();
  await expect(slow).toHaveCount(0);
});

test("misslyckad kartpåfyllning försöker inte igen i loop men kan göras om (#465)", async ({
  page,
}) => {
  const mocked = await setup(page, { mapPaging: true, mapFailOnce: true });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("button", { name: "Karta", exact: true }).click();
  const refillCount = () => mocked.getMapSearchCalls().filter((call) => call.offset > 0).length;
  await expect.poll(refillCount).toBe(1);
  await page.waitForTimeout(500);
  expect(mocked.getMapSearchCalls().filter((call) => call.offset > 0)).toHaveLength(1);

  await search.getByRole("button", { name: "Lista", exact: true }).click();
  await search.getByRole("button", { name: "Karta", exact: true }).click();
  await expect.poll(refillCount).toBeGreaterThanOrEqual(2);
});

test("fokuserade namnförslag kan faktiskt hämtas om efter providerfel (#465)", async ({ page }) => {
  const mocked = await setup(page, {
    hintFixtures: true,
    providerOnly: true,
    hintSearchFailsOnce: true,
  });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen" }).fill("Ox Lan");
  await expect(
    search.getByRole("listbox").getByText("Alla sökförslag kunde inte hämtas."),
  ).toBeVisible();
  await expect(
    search.getByRole("button", { name: "Lägg till ett ställe som saknas" }),
  ).toBeEnabled();
  await expect(search.getByRole("button", { name: /Visa sökresultat/ })).toBeVisible();
  await search.getByRole("listbox").getByRole("button", { name: "Försök igen" }).click();
  await expect(search.getByRole("listbox").getByText("Ox Lan i närheten")).toBeVisible();
  expect(mocked.getHintSearchCount()).toBe(2);
});

test("partiellt fel visar fungerande förslag, berört område och tillåter omförsök (#465)", async ({
  page,
}) => {
  const mocked = await setup(page, {
    hintFixtures: true,
    providerOnly: true,
    hintPartialOnce: true,
  });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen" }).fill("Ox Lan");
  await expect(search.getByRole("listbox").getByText("Ox Lan i närheten")).toBeVisible();
  await expect(
    search.getByRole("listbox").getByText(/Kunde inte hämta sökförslag för Nacka/),
  ).toBeVisible();
  await search.getByRole("listbox").getByRole("button", { name: "Försök igen" }).click();
  await expect.poll(mocked.getHintSearchCount).toBe(2);
  await expect(search.getByRole("listbox").getByText("Ox Lan i närheten")).toBeVisible();
  await expect(
    search.getByRole("listbox").getByText(/Kunde inte hämta sökförslag för Nacka/),
  ).toHaveCount(0);
  expect(mocked.getHintSearchCount()).toBe(2);
});

test("valt namnförslag öppnar samma platsdialog direkt och återgår utan hopp (#465)", async ({
  page,
}) => {
  const mocked = await setup(page, {
    hintFixtures: true,
    providerOnly: true,
    hintResolution: "slow",
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();

  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = search.getByRole("combobox", { name: "Sök matställen", exact: true });
  await input.fill("Ox Lan");
  const option = search
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasText: "Ox Lan i närheten" });
  await expect(option).toBeVisible();
  const hintCountBeforeSelection = mocked.getHintSearchCount();
  const searchPosition = await search.boundingBox();
  expect(searchPosition).not.toBeNull();
  await option.click();
  const details = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await expect(details).toBeVisible({ timeout: 1000 });
  await expect(details.getByTestId("pending-name-hint-loading")).toBeVisible();
  await expect(details).toHaveCSS("outline-style", "none");
  const loadingPosition = await details.boundingBox();
  expect(loadingPosition).not.toBeNull();
  expect(Math.abs(loadingPosition!.y - searchPosition!.y)).toBeLessThan(2);
  await expect(details.getByText("Ox Lan i närheten")).toBeVisible();
  await expect(details.getByText("Näragatan 1")).toBeVisible();
  await expect(
    details.getByRole("button", { name: "Lägg till i gruppen", exact: true }),
  ).toHaveCount(0);
  await noOverflow(page);

  const fs = await import("node:fs/promises");
  await fs.mkdir("visual-review", { recursive: true });
  await page.screenshot({ path: "visual-review/issue-465-name-hint-loading-360.png" });

  await expect(details.getByTestId("pending-place-practical-info")).toBeVisible({
    timeout: 15_000,
  });
  await expect(details.getByTestId("pending-name-hint-loading")).toHaveCount(0);
  await expect(details).toHaveCSS("outline-style", "none");
  const resolvedPosition = await details.boundingBox();
  expect(resolvedPosition).not.toBeNull();
  // Tiny subpixel/animation drift is acceptable; a recentering jump is not.
  expect(Math.abs(resolvedPosition!.y - loadingPosition!.y)).toBeLessThanOrEqual(6);
  await expect(
    details.getByRole("button", { name: "Lägg till i gruppen", exact: true }),
  ).toBeVisible();
  await details.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();

  const returned = page.getByRole("dialog", { name: "Lägg till matställe" });
  await expect(returned).toHaveAttribute("data-search-shell", "focused");
  await expect(returned.getByRole("combobox", { name: "Sök matställen" })).toHaveValue("Ox Lan");
  await expect(returned.getByText("Inga matställen hittades")).toBeHidden();
  await expect(returned.getByRole("listbox")).toBeVisible({ timeout: 10_000 });
  await expect(returned.getByText("Ox Lan i närheten")).toBeVisible();
  expect(mocked.getHintSearchCount()).toBe(hintCountBeforeSelection);
  const bounds = await returned.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.y).toBeLessThanOrEqual(20);
  await noOverflow(page);
  await page.screenshot({ path: "visual-review/issue-465-name-hint-return-360.png" });
});

test("autocomplete → detalj → tillbaka → full söklista hämtar resultat efter ommontering (#491)", async ({
  page,
}) => {
  await setup(page, { hintFixtures: true, providerOnly: true });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen" }).fill("Ox Lan");
  await search
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasText: "Ox Lan i närheten" })
    .click();
  const details = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await expect(details.getByTestId("pending-place-practical-info")).toBeVisible();
  await details.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();
  await expect(search).toHaveAttribute("data-search-shell", "focused");
  await search.getByRole("button", { name: /Visa sökresultat/ }).click();
  await expect(search).toHaveAttribute("data-search-shell", "browse");
  await expect(search.getByText("Söker…", { exact: true })).toBeHidden({ timeout: 15_000 });
  await expect(
    search.getByRole("button", { name: `Visa information om ${provider.name}` }),
  ).toBeVisible();
  await noOverflow(page);
});

test("misslyckad namnverifiering kan försöka igen och avbrutet anrop får inte öppna stället (#465)", async ({
  page,
}) => {
  await setup(page, { hintFixtures: true, providerOnly: true, hintResolution: "fail-once" });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = search.getByRole("combobox", { name: "Sök matställen", exact: true });
  await input.fill("Ox Lan");
  await search
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasText: "Ox Lan i närheten" })
    .click();

  const detail = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await expect(detail.getByRole("alert")).toContainText("Kunde inte öppna stället", {
    timeout: 15_000,
  });
  await expect(detail.getByText("Inget har lagts till i gruppen.")).toBeVisible();
  await detail.getByRole("button", { name: "Försök igen" }).click();
  await expect(detail.getByTestId("pending-name-hint-loading")).toBeVisible();
  await detail.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();

  await expect(search).toHaveAttribute("data-search-shell", "focused");
  await expect(input).toHaveValue("Ox Lan");
  // The now-stale successful retry must be ignored rather than opening a new dialog.
  await page.waitForTimeout(1600);
  await expect(page.getByRole("dialog", { name: "Lägg till i gruppen" })).toHaveCount(0);
  await noOverflow(page);
});

test("breddad namnsökning bevaras efter öppning och stängning av stället (#465)", async ({
  page,
}) => {
  const mocked = await setup(page, {
    hintFixtures: true,
    providerOnly: true,
    hintResolution: "slow",
  });
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  await search.getByRole("combobox", { name: "Sök matställen" }).fill("Ox Lan");
  const list = search.getByRole("listbox");
  await list.getByRole("button", { name: "Sök längre bort" }).click();
  await expect(list.getByText("Ox Lan i Stuttgart")).toBeVisible();
  const before = mocked.getHintSearchCount();

  await list.getByRole("option").filter({ hasText: "Ox Lan i Stuttgart" }).click();
  const details = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await expect(details.getByTestId("pending-name-hint-loading")).toBeVisible();
  await expect(details.getByTestId("pending-place-practical-info")).toBeVisible({
    timeout: 15_000,
  });
  await details.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();

  const returned = page.getByRole("dialog", { name: "Lägg till matställe" });
  await expect(returned).toHaveAttribute("data-search-shell", "focused");
  await expect(returned.getByRole("listbox").getByText("Ox Lan i Stuttgart")).toBeVisible();
  await expect(returned.getByRole("button", { name: "Visa närmare förslag" })).toBeVisible();
  expect(mocked.getHintSearchCount()).toBe(before);
  await noOverflow(page);
});

test("byte av sökfilter under pågående Visa fler återställer paginering (#512)", async ({
  page,
}) => {
  const mocked = await setup(page, { mapPaging: true, holdFirstMore: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Lägg till matställe" });
  const query = search.getByRole("combobox", { name: "Sök matställen" });
  await query.fill("Pizza");
  await search.getByRole("listbox").getByRole("option").filter({ hasText: "Pizza" }).click();
  const more = search.getByRole("button", { name: "Visa fler", exact: true });
  try {
    await more.click();
    await expect
      .poll(() =>
        mocked.getMapSearchCalls().some((call) => call.filter.includes("pizza") && call.offset > 0),
      )
      .toBe(true);
    await search.getByRole("button", { name: "Ta bort filtret Pizza" }).click();
    await query.fill("Sushi");
    await search.getByRole("listbox").getByRole("option").filter({ hasText: "Sushi" }).click();
    await expect(more).toBeEnabled();
    await more.click();
    await expect
      .poll(() =>
        mocked.getMapSearchCalls().some((call) => call.filter.includes("sushi") && call.offset > 0),
      )
      .toBe(true);
    await expect(search.getByText("Visar 40 träffar hittills")).toBeVisible();
  } finally {
    mocked.releaseFirstMore();
  }
  await noOverflow(page);
});
