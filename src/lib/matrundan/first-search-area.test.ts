import { expect, test } from "bun:test";
import { adapter } from "./testing/geoapify-adapter-fixture";

const userId = "38910000-0000-4000-8000-000000000003";
const request = {
  groupId: "38910000-0000-4000-8000-000000000001",
  sourceId: "station",
  placeId: "station",
  mode: "point",
  text: "Stationsgatan",
  radius: 3,
  expectedRadius: 1,
};
function setup(member = true) {
  const writes: unknown[] = [];
  const api = adapter(
    () => ({
      features: [
        {
          properties: {
            place_id: "station",
            result_type: "building",
            street: "Stationsgatan",
            housenumber: "2",
            city: "Teststad",
            formatted: "Stationsgatan 2, Teststad",
            lat: 59,
            lon: 18,
          },
        },
      ],
    }),
    {
      userId,
      supabase: { rpc: async () => ({ data: member ? {} : null, error: null }) },
      adminRpc: async (name, args) => {
        writes.push({ name, args });
        return { data: writes.length === 1 ? "new-id" : null, error: null };
      },
    },
  );
  return { api, writes };
}

test("första förvalet använder medlemskap före platsuppslag (#507)", async () => {
  const { api, writes } = setup(false);
  await expect(api.saveFirst(request)).rejects.toThrow("Gruppen");
  expect(api.calls).toHaveLength(0);
  expect(writes).toHaveLength(0);
});

test("avvisar ändrad plats och fel söksätt utan att skriva (#507)", async () => {
  const { api, writes } = setup();
  for (const change of [
    { placeId: "wrong" },
    { mode: "boundary", radius: null },
    { radius: null },
  ]) {
    expect((await api.saveFirst({ ...request, ...change })).status).toBe("changed");
  }
  expect(writes).toHaveLength(0);
});

test("sparar verifierad plats och rätt aktör en gång vid omförsök (#507)", async () => {
  const { api, writes } = setup();
  expect((await api.saveFirst({ ...request, lat: 0, lng: 0, actor: "wrong" })).status).toBe(
    "saved",
  );
  expect(writes[0]).toMatchObject({
    name: "save_first_search_area_v1",
    args: {
      _actor: userId,
      _group_id: request.groupId,
      _area: { placeId: "station", lat: 59, lng: 18, searchMode: "point" },
      _radius: 3,
      _expected_radius: 1,
    },
  });
  expect((await api.saveFirst(request)).status).toBe("conflict");
});
