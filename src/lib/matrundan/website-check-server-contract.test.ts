import { describe, expect, test } from "bun:test";

const boundary = await Bun.file("src/lib/matrundan/website-check.functions.ts").text();
const server = await Bun.file("src/lib/matrundan/website-check.server.ts").text();

describe("länkkontrollens servergräns (#590)", () => {
  test("kräver inloggning och att databasen släpper fram kontrollen före hämtningen", () => {
    expect(boundary).toContain(".middleware([requireSupabaseAuth])");
    const gate = boundary.indexOf('"begin_place_website_check_v1"');
    expect(gate).toBeGreaterThan(-1);
    expect(boundary.indexOf("checkWebsiteReachable(website)")).toBeGreaterThan(gate);
    expect(boundary).toContain('if (allowed.error || allowed.data !== true) return "unknown"');
    expect(boundary).not.toContain("supabaseAdmin");
  });

  test("sidans innehåll och adressen lämnar aldrig servern", () => {
    expect(server).not.toMatch(/response\.(text|arrayBuffer|blob)\(/);
    expect(server + boundary).not.toContain("console.");
  });
});
