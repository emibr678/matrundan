import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = readFileSync(
  resolve(process.cwd(), "src/lib/matrundan/geoapify-place-details.functions.ts"),
  "utf8",
);
const provider = readFileSync(
  resolve(process.cwd(), "src/lib/matrundan/place-details-provider.server.ts"),
  "utf8",
);
const shape = readFileSync(
  resolve(process.cwd(), "src/lib/matrundan/place-external-details.ts"),
  "utf8",
);

describe("Geoapifys platsdetaljer", () => {
  test("hämtas endast bakom autentisering och gruppskyddad RPC", () => {
    expect(source).toContain(".middleware([requireSupabaseAuth])");
    expect(source).toContain('rpc("get_place_external_info_context_v4"');
    expect(source).toContain('rpc("get_place_external_info_context_v3"');
    expect(source).toContain('rpc("get_place_external_info_context_v2"');
    expect(source).toContain('rpc("get_place_external_info_context_v1"');
    expect(source).toContain("groupId: z.string().uuid()");
    expect(source).toContain("placeId: z.string().uuid()");
    expect(source).toContain("forceRefresh: z.boolean().optional().default(false)");
  });

  test("återanvänder en färsk snapshot och begränsar manuell omhämtning", () => {
    expect(source).toContain("SNAPSHOT_MAX_AGE_MS");
    expect(source).toContain("MANUAL_REFRESH_MIN_AGE_MS");
    expect(source).toContain("if (!data.forceRefresh && snapshotAge <= SNAPSHOT_MAX_AGE_MS)");
    expect(source).toContain("if (data.forceRefresh && snapshotAge <= MANUAL_REFRESH_MIN_AGE_MS)");
  });

  test("sparar en verifierad global snapshot endast genom serverrollen", () => {
    expect(source).toContain('import("@/integrations/supabase/client.server")');
    expect(source).toContain("supabaseAdmin.rpc.bind(supabaseAdmin)");
    expect(source).toContain('rpc("save_place_external_info_snapshot_v3"');
    expect(source).toContain('rpc("save_place_external_info_snapshot_v2"');
    expect(source).toContain('rpc("save_place_external_info_snapshot_v1"');
    expect(source).toContain("await saveVerifiedSnapshot(");
  });

  test("API-nyckeln stannar på servern och rådata returneras inte", () => {
    // Leverantörsanropet ligger i en servermodul som bara laddas inne i handlers.
    expect(source).toContain('await import("./place-details-provider.server")');
    expect(source).not.toContain("GEOAPIFY_API_KEY");
    expect(provider).toContain("process.env.GEOAPIFY_API_KEY");
    expect(provider).toContain('new URL("https://api.geoapify.com/v2/place-details")');
    expect(provider).toContain("parseOpeningHours(rawOpeningHours)");
    expect(provider).toContain("location: normalizeExternalLocation(properties)");
    expect(provider).not.toContain("return properties");
    expect(source).not.toContain("return parsed.data;");
  });

  test("svaret är begränsat till normaliserade produktuppgifter", () => {
    expect(shape).toContain("openingHours: OpeningHoursSchedule | null");
    expect(shape).toContain("website: string | null");
    expect(shape).toContain("timezone: string | null");
    expect(shape).toContain("location: ExternalPlaceLocation | null");
    expect(shape).toContain("fetchedAt: string");
    expect(shape).toContain("attribution: string");
  });

  test("kanonisk adress ändras endast genom serverstyrd, uttrycklig handling", () => {
    expect(source).toContain("export const applyGeoapifyPlaceLocation");
    expect(source).toContain("if (!verified.context.canApplyLocation)");
    expect(source).toContain("const adminRpc = supabaseAdmin.rpc.bind(supabaseAdmin)");
    expect(source).toContain('adminRpc("apply_place_external_location_v1"');
    expect(source).toContain("_actor_id: context.userId");
    expect(source).toContain("Kartdatan innehåller ingen säker adress och position att använda");
  });

  test("namn-som-adress avvisas även vid detaljhämtning", () => {
    expect(provider).toContain("const placeName = text(properties.name)");
    expect(provider).toContain("isCredibleStreetAddress(addressLine, placeName)");
    expect(provider).toContain("isUsableExternalLocation(location, placeName)");
  });
});
