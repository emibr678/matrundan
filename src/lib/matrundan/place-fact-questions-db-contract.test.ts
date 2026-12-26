import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const migration = ["20261226090000_place_fact_questions", "20261227090000_place_website_check"]
  .map((name) => readFileSync(resolve(root, `supabase/migrations/${name}.sql`), "utf8"))
  .join("\n");
const client = [
  "src/lib/matrundan/practical-info.ts",
  "src/lib/matrundan/live-admin-4b.ts",
  "src/lib/matrundan/live-repository.ts",
]
  .map((path) => readFileSync(resolve(root, path), "utf8"))
  .join("\n");

function fn(name: string): string {
  const start = migration.search(new RegExp(`CREATE (OR REPLACE )?FUNCTION ${name}\\(`));
  expect(start).toBeGreaterThan(-1);
  return migration.slice(start, migration.indexOf("$function$;", start));
}

/** Allt som klienten anropar för frågorna (Issue #590). */
const CLIENT_RPCS = [
  "get_group_place_practical_info_v3",
  "list_group_closed_places_v1",
  "update_group_place_practical_info_v5",
  "answer_place_fact_question_v1",
  "answer_place_hours_still_valid_v1",
  "decline_place_location_v1",
  "set_group_place_closed_v1",
];

describe("ja- och nej-frågor om platsuppgifter (#590)", () => {
  test("svaren går bara att nå via servern", () => {
    expect(migration).toContain("ALTER TABLE public.place_fact_answers ENABLE ROW LEVEL SECURITY");
    expect(migration).toMatch(
      /REVOKE ALL ON (TABLE )?public\.place_fact_answers FROM PUBLIC, anon, authenticated/,
    );
  });

  test("klient och databas är överens om funktionerna", () => {
    for (const name of CLIENT_RPCS) {
      expect(client).toContain(`"${name}"`);
      expect(fn(`public.${name}`)).toContain("SECURITY DEFINER");
    }
  });

  test("ett svar kräver skrivbar grupp och användaren tas aldrig emot från klienten", () => {
    for (const name of CLIENT_RPCS.slice(2)) {
      const sql = fn(`public.${name}`);
      expect(sql).toContain("private.require_writable_group_place_v1(_group_id, _place_id)");
      expect(sql.slice(0, sql.indexOf("$function$"))).not.toContain("_user_id");
    }
    const guard = fn("private.require_writable_group_place_v1");
    expect(guard).toContain("auth.uid()");
    expect(guard).toContain("group_is_active");
  });

  test("läsningen avslöjar varken person, grupp eller hur många som svarat", () => {
    const read = fn("public.get_group_place_practical_info_v3");
    for (const secret of ["created_by", "public_source_url", "place_fact_answers", "count("]) {
      expect(read).not.toContain(secret);
    }
    const question = fn("private.group_place_field_state_v1").match(
      /_question := jsonb_build_object\([\s\S]*?\n {4}\);/,
    )?.[0];
    expect(question).toBeDefined();
    expect(question).not.toMatch(/created_by|group_id|user_id/);
  });

  test("befintliga uppgifter raderas aldrig", () => {
    expect(migration).not.toMatch(
      /\b(DROP TABLE|TRUNCATE|DELETE FROM public\.(places|group_places|place_shared_facts))\b/,
    );
  });
});
