import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Databasens beteende prövas i supabase/tests/set-group-place-occasions-if-missing.test.sql.
const root = resolve(import.meta.dir, "../../..");
const liveAdmin = readFileSync(resolve(root, "src/lib/matrundan/live-admin-4b.ts"), "utf8");

describe("Issue #577 — Typ av upplevelse sparas bara när den saknas", () => {
  test("klienten faller aldrig tillbaka på hela metadataraden", () => {
    const fn = liveAdmin.slice(
      liveAdmin.indexOf("export async function setGroupPlaceOccasionsIfMissing"),
    );
    expect(fn).toContain('"set_group_place_occasions_if_missing_v1"');
    expect(fn.slice(0, fn.indexOf("\n}\n"))).not.toContain("update_group_place_metadata");
  });
});
