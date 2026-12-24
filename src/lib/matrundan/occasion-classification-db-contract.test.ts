import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../..");
const migration = readFileSync(
  resolve(root, "supabase/migrations/20261223120000_set_group_place_occasions_if_missing.sql"),
  "utf8",
);
const pgTap = readFileSync(
  resolve(root, "supabase/tests/set-group-place-occasions-if-missing.test.sql"),
  "utf8",
);
const preflight = readFileSync(
  resolve(root, "supabase/production-preflight-historical-reviews.sql"),
  "utf8",
);
const liveAdmin = readFileSync(resolve(root, "src/lib/matrundan/live-admin-4b.ts"), "utf8");

describe("Issue #577 — Typ av upplevelse sparas bara när den saknas", () => {
  test("funktionen är additiv och litar bara på auth.uid() och aktivt medlemskap", () => {
    expect(migration).toContain(
      "CREATE OR REPLACE FUNCTION public.set_group_place_occasions_if_missing_v1(",
    );
    expect(migration).toContain("RETURNS text[]");
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path TO 'public'");
    expect(migration).toContain("_uid uuid := auth.uid()");
    expect(migration).toContain("public.group_is_active(_group_id)");
    expect(migration).toContain("public.has_membership(_group_id, _uid)");
    expect(migration).not.toMatch(/\b(DROP|DELETE|TRUNCATE|ALTER TABLE)\b/);
  });

  test("validerar en eller två olika tillåtna typer", () => {
    expect(migration).toContain("cardinality(_occasions) NOT BETWEEN 1 AND 2");
    expect(migration).toContain("value IS NULL OR value NOT IN ('snabbt', 'avslappnat', 'middag')");
    expect(migration).toContain("count(DISTINCT value)");
    expect(migration).toContain("Välj en eller två olika typer av upplevelse");
  });

  test("skriver bara occasions på en tom aktiv relation och returnerar typen som gäller", () => {
    const update = migration.slice(migration.indexOf("UPDATE public.group_places"));
    expect(update).toContain("SET occasions = _normalized,");
    expect(update).toContain("updated_at = now()");
    expect(update).toContain("AND collection_status = 'active'");
    expect(update).toContain("AND cardinality(COALESCE(occasions, '{}'::text[])) = 0;");
    expect(update.slice(0, update.indexOf(";"))).not.toMatch(
      /category_override|cuisines_override|symbol_override|notes/,
    );
    expect(migration).toContain("RETURN _effective;");
  });

  test("bara inloggade får anropa, och efterkontrollen ser funktionen", () => {
    expect(migration).toContain("FROM PUBLIC, anon;");
    expect(migration).toContain("TO authenticated, service_role;");
    expect(preflight).toContain("review-classification:set-if-missing-rpc");
    expect(preflight).toContain("review-classification:no-anon-set-if-missing-grant");
  });

  test("pgTAP täcker kapplöpning, medlemskap och arkiv", () => {
    expect(pgTap).toContain("A later choice does not overwrite and returns the type that applies");
    expect(pgTap).toContain("Non-member rejected");
    expect(pgTap).toContain("Former member rejected");
    expect(pgTap).toContain("Archived group is read-only");
    expect(pgTap).toContain("Other group metadata is untouched");
  });

  test("klienten faller aldrig tillbaka på hela metadataraden", () => {
    const fn = liveAdmin.slice(
      liveAdmin.indexOf("export async function setGroupPlaceOccasionsIfMissing"),
    );
    expect(fn).toContain('"set_group_place_occasions_if_missing_v1"');
    expect(fn.slice(0, fn.indexOf("\n}\n"))).not.toContain("update_group_place_metadata");
  });
});
