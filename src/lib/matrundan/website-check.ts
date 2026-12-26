import { checkPlaceWebsite } from "./website-check.functions";

/**
 * `ok`: sidan svarade. `broken`: adressen finns inte eller sidan är borta.
 * `unknown`: gick inte att avgöra, och ska aldrig hindra en sparning.
 */
export type WebsiteCheckStatus = "ok" | "broken" | "unknown";

const CLIENT_TIMEOUT_MS = 6_000;

/** Provar länken via servern. Fel eller lång väntan får aldrig stoppa sparningen. */
export async function checkWebsite(
  groupId: string,
  placeId: string,
  website: string,
): Promise<WebsiteCheckStatus> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<WebsiteCheckStatus>((resolve) => {
    timer = setTimeout(() => resolve("unknown"), CLIENT_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      checkPlaceWebsite({ data: { groupId, placeId, website } }),
      timeout,
    ]);
  } catch {
    return "unknown";
  } finally {
    clearTimeout(timer);
  }
}
