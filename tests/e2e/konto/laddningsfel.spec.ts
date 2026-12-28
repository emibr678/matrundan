import { expect, test } from "../helpers/test";
import { CURRENT_GROUP_STATE_RPC } from "../../../src/lib/matrundan/read-model-version";
import { groupState, mockLiveBackend, RpcResponse } from "../helpers/live-backend";
import { seedLiveSession } from "../helpers/live-session";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";

test("ett RPC-fel lämnar laddningsläget och kan återförsökas", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedLiveSession(page, USER_ID);

  let attempts = 0;
  await mockLiveBackend(page, {
    groups: [{ id: GROUP_ID, name: "Testgruppen" }],
    rpc: {
      [CURRENT_GROUP_STATE_RPC]: () => {
        attempts += 1;
        if (attempts === 1) {
          return new RpcResponse(500, {
            code: "XX000",
            message: "Tillfälligt fel vid läsning av gruppens data",
          });
        }
        return groupState({ currentUserId: USER_ID, group: { id: GROUP_ID, name: "Testgruppen" } });
      },
    },
  });

  await page.goto("/");

  await expect(page.getByText("Kunde inte läsa gruppens data.")).toBeVisible();
  await expect(page.getByText("Hämtar gruppens data…")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Försök igen" })).toBeVisible();

  const widths = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);

  await page.getByRole("button", { name: "Försök igen" }).click();

  await expect(page.getByRole("heading", { name: "Börja med ett ställe" })).toBeVisible();
  await expect(page.getByText("Kunde inte läsa gruppens data.")).toHaveCount(0);
  expect(attempts).toBe(2);
});
