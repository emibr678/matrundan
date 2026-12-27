import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const route = readFileSync(resolve(root, "src/routes/api/visit-photo.$deliveryToken.ts"), "utf8");
const server = readFileSync(
  resolve(root, "src/lib/matrundan/visit-photo-delivery.server.ts"),
  "utf8",
);
const edgeFunction = readFileSync(
  resolve(root, "supabase/functions/visit-photo-delivery/index.ts"),
  "utf8",
);
const repository = readFileSync(resolve(root, "src/lib/matrundan/live-repository.ts"), "utf8");

describe("Issue #179 cross-group-bilder", () => {
  test("rå Storage-sökväg löses endast i betrodd backend efter verifierad bearer-session", () => {
    expect(route).toContain('createFileRoute("/api/visit-photo/$deliveryToken")');
    expect(route).toContain('import("@/lib/matrundan/visit-photo-delivery.server")');
    expect(server).toContain("/functions/v1/visit-photo-delivery");
    expect(server).not.toContain("supabaseAdmin");
    expect(edgeFunction).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(edgeFunction).toContain("admin.auth.getUser(token)");
    expect(edgeFunction).toContain('"resolve_visit_photo_delivery_v1"');
    expect(edgeFunction).toContain('.from("visit-photos")');
    expect(edgeFunction).toContain('"cache-control": "private, no-store"');
    expect(repository).toContain("createDeliveredVisitPhotoUrls");
  });
});
