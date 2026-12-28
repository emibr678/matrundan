// Testköket: ett inloggat live-scenario med ett ställe i en grupp, som
// testerna av ställets praktiska information utgår från.
import type { Page } from "@playwright/test";
import { groupPlace, type GroupStatePlace } from "./live-backend";

export const TESTKOKET_USER_ID = "11111111-1111-4111-8111-111111111111";
export const TESTKOKET_GROUP_ID = "22222222-2222-4222-8222-222222222222";
export const TESTKOKET_PLACE_ID = "33333333-3333-4333-8333-333333333333";
export const TESTKOKET_PROVIDER_PLACE_ID = "geo-testkoket";

export function testkoketPlace(place: Partial<GroupStatePlace> = {}): GroupStatePlace {
  return groupPlace({
    id: TESTKOKET_PLACE_ID,
    name: "Testköket",
    canonicalCategory: "restaurang",
    categoryOverride: null,
    cuisines: ["Svenskt"],
    canonicalCuisines: ["Svenskt"],
    cuisinesOverride: null,
    address: "Testgatan 1",
    area: "Enskede",
    lat: 59.283,
    lng: 18.07,
    website: null,
    canonicalWebsite: null,
    websiteOverride: null,
    sources: [
      { provider: "geoapify", providerPlaceId: TESTKOKET_PROVIDER_PLACE_ID, status: "active" },
    ],
    addedBy: TESTKOKET_USER_ID,
    ...place,
  });
}

/** Lägger kartleverantörens uppgifter om stället i webbläsarens cache, så att inget hämtas. */
export async function seedTestkoketExternalInfo(page: Page, details: unknown) {
  await page.addInitScript(
    ({ cacheKey, cacheValue }) => {
      window.sessionStorage.setItem(cacheKey, JSON.stringify(cacheValue));
    },
    {
      cacheKey: `matrundan.place-external-info.v3.${TESTKOKET_PROVIDER_PLACE_ID}`,
      cacheValue: { cachedAt: new Date().toISOString(), details },
    },
  );
}
