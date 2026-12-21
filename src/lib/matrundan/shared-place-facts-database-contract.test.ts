import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (name: string) =>
  readFileSync(resolve(process.cwd(), "supabase/migrations", name), "utf8");
const reports = read("20261220120000_place_report_maintenance_sharing.sql");
const facts = read("20261220121000_shared_place_facts.sql");
const reverify = read("20261220122000_place_reverification.sql");
const fixes = read("20261221090000_practical_info_review_fixes.sql");

function fn(sql: string, name: string, schema = "public"): string {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION ${schema}.${name}(`);
  expect(start).toBeGreaterThan(-1);
  const end = sql.indexOf("$function$;", start);
  return sql.slice(start, end);
}

describe("gemensamma platsuppgifter (#133/#558)", () => {
  test("tabellen saknar grupp och nås bara via RPC", () => {
    const table = facts.slice(
      facts.indexOf("CREATE TABLE IF NOT EXISTS public.place_shared_facts"),
      facts.indexOf(");", facts.indexOf("CREATE TABLE IF NOT EXISTS public.place_shared_facts")),
    );
    expect(table).not.toContain("group_id");
    expect(facts).toContain("ALTER TABLE public.place_shared_facts ENABLE ROW LEVEL SECURITY");
    expect(facts).toContain(
      "REVOKE ALL ON TABLE public.place_shared_facts FROM PUBLIC, anon, authenticated",
    );
  });

  test("gruppens läsning exponerar varken källa, aktör eller grupp", () => {
    const read = fn(facts, "get_group_place_practical_info_v2");
    expect(read).not.toContain("public_source_url");
    expect(read).not.toContain("created_by");
    expect(read).not.toContain("'groupId'");
  });

  test("delning sker bara för uttryckligen valda, ändrade fält under lås och med stale-skydd", () => {
    const update = fn(facts, "update_group_place_practical_info_v2");
    expect(update).toContain("FOR UPDATE");
    expect(update).toContain(
      "_current.practical_info_updated_at IS DISTINCT FROM _expected_updated_at",
    );
    expect(update).toContain("IF _website_changed THEN");
    expect(update).toContain("'website' = ANY(_share)");
    expect(update).toContain("'opening_hours' = ANY(_share)");
    expect(update).toContain("website_cross_group_proposal_at = NULL");
  });

  test("äldre vägar delar inget och kan inte läsa eller tillämpa gamla förslag", () => {
    expect(fn(facts, "update_group_place_practical_info_v1")).toContain("'{}'");
    expect(fn(facts, "cross_group_practical_info_candidate_v1")).toContain("'none'");
    expect(fn(facts, "apply_cross_group_practical_info_suggestion_v1")).toContain(
      "Förslaget är inte längre tillgängligt",
    );
  });

  test("snapshot-RPC:er och interna hjälpare är låsta till servern", () => {
    expect(facts).toMatch(
      /REVOKE ALL ON FUNCTION public\.save_place_external_info_snapshot_v3\([\s\S]*?FROM PUBLIC, anon, authenticated;/,
    );
    for (const helper of [
      "merge_place_external_info_snapshot_v1",
      "share_place_fact_from_group_v1",
      "upsert_place_quality_candidate_v1",
      "place_current_facts_v1",
    ]) {
      expect(facts).toMatch(
        new RegExp(
          `REVOKE ALL ON FUNCTION public\\.${helper}\\([\\s\\S]*?FROM PUBLIC, anon, authenticated;`,
        ),
      );
      expect(facts).not.toMatch(
        new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${helper}\\([^;]*TO authenticated`),
      );
    }
  });

  test("ett saknat värde raderar inget; okänt räknas aldrig som borttaget", () => {
    const compat = fn(facts, "save_place_external_info_snapshot_v2");
    expect(compat).toContain("_website, false, _opening_hours, false");
  });

  test("platsunderhållets lista kräver behörighet och visar bara uttryckligt delad rapporttext", () => {
    const list = fn(facts, "list_place_maintenance_work_items_v2");
    expect(list).toContain("FROM public.place_maintainers pm WHERE pm.user_id = _uid");
    expect(list).toContain("WHEN r.description_shared_at IS NOT NULL THEN r.description");
    expect(list).not.toContain("'groupId'");
    expect(list).not.toContain("created_by");
    expect(list).not.toContain("group_id");
  });

  test("breda källupplösningar är begränsade till rätt ärendetyp", () => {
    expect(fn(facts, "resolve_place_improvement_candidate_for_active_source_v1")).toContain(
      "reason = 'unmatched_verified_manual'",
    );
  });

  test("nya platskopplade tabeller skyddas vid sammanföring av dubbletter", () => {
    for (const [sql, table] of [
      [facts, "place_shared_facts"],
      [reverify, "place_reverification_state"],
    ] as const) {
      expect(sql).toMatch(
        new RegExp(`CREATE TRIGGER z_place_merge_fence[\\s\\S]*?ON public\\.${table}`),
      );
      expect(sql).toMatch(
        new RegExp(`CREATE TRIGGER place_merge_current[\\s\\S]*?ON public\\.${table}`),
      );
    }
    expect(fn(facts, "place_merge_references_v1", "private")).toContain("place_shared_facts");
  });
});

describe("rapporter till platsunderhållet", () => {
  test("städningen rör bara exakta automatiska rapporter", () => {
    expect(reports).toContain("r.status = 'open'");
    expect(reports).toContain("r.osm_note_id IS NULL");
    expect(reports).toContain("r.created_at < '2026-12-20T12:00:00Z'::timestamptz");
    expect(reports).not.toMatch(/DELETE\s+FROM/i);
  });
});

describe("återverifiering (#557)", () => {
  test("allt utom sammanfattningen är bara för serverrollen", () => {
    for (const name of [
      "plan_place_reverification_v1",
      "start_place_reverification_run_v1",
      "claim_place_reverification_batch_v1",
      "complete_place_reverification_v1",
      "finish_place_reverification_run_v1",
    ]) {
      expect(reverify).toMatch(
        new RegExp(
          `REVOKE ALL ON FUNCTION public\\.${name}\\([^;]*FROM PUBLIC, anon, authenticated;`,
        ),
      );
      expect(reverify).toMatch(
        new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^;]*TO service_role;`),
      );
    }
  });

  test("reservationen är serialiserad, tidsbegränsad och respekterar budget och dagligt tak", () => {
    const claim = fn(reverify, "claim_place_reverification_batch_v1");
    expect(claim).toContain("pg_advisory_xact_lock");
    expect(claim).toContain("interval '10 minutes'");
    expect(claim).toContain("_run.budget - _run.claimed");
    expect(claim).toContain("place_reverification_remaining_today_v1()");
  });

  test("bara den körning som håller leasen kan slutföra, och ett fel ändrar inga fält", () => {
    const complete = fn(reverify, "complete_place_reverification_v1");
    expect(complete).toContain("'stale'");
    expect(complete).toContain("claim_run_id");
  });

  test("planen är en ren läsning", () => {
    const plan = fn(reverify, "plan_place_reverification_v1");
    expect(plan).toContain("STABLE");
    expect(plan).not.toMatch(/INSERT|UPDATE|DELETE/);
  });
});

describe("rättningar efter granskning av PR #560", () => {
  const LOCK = "hashtextextended('matrundan.place_fact:'";

  test("delning av öppettider använder bara en uttryckligen angiven källa", () => {
    const update = fn(fixes, "update_group_place_practical_info_v3");
    expect(update).toContain("_opening_hours_override, _share_source");
    expect(update).not.toMatch(/COALESCE\(_source_website, _website/);
    expect(update).not.toContain("_current.website_override)");
    // v2 är en tunn väg utan implicit källa.
    expect(fn(fixes, "update_group_place_practical_info_v2")).toContain("_share_fields, NULL,");
  });

  test("bara angivna fält skrivs, med egen tid per fält och versionskontroll", () => {
    const update = fn(fixes, "update_group_place_practical_info_v3");
    expect(update).toContain("_write_website := 'website' = ANY(_fields_n)");
    expect(update).toContain("_write_hours := 'opening_hours' = ANY(_fields_n)");
    expect(update).toContain("NOT _share <@ _fields_n");
    expect(update).toContain("website_override_updated_at = _next_website_at");
    expect(update).toContain("opening_hours_override_updated_at = _next_hours_at");
    expect(update).toContain(
      "_current.practical_info_updated_at IS DISTINCT FROM _expected_updated_at",
    );
    expect(fn(fixes, "get_group_place_practical_info_v2")).toContain("'openingHoursUpdatedAt'");
  });

  test("delning, avstämning och beslut serialiseras per ställe och fält", () => {
    const share = fn(fixes, "share_place_fact_from_group_v1");
    expect(share).toContain(LOCK);
    expect(share).toContain("EXCEPTION WHEN unique_violation");
    expect(share).toContain("_fact.created_by IS NOT NULL AND _actor IS NOT NULL");
    expect(fn(fixes, "reconcile_place_shared_fact_v1")).toContain(LOCK);
    const decide = fn(fixes, "decide_place_fact_conflict_v2");
    expect(decide).toContain("pg_advisory_xact_lock");
    expect(decide.indexOf("pg_advisory_xact_lock")).toBeLessThan(decide.indexOf("FOR UPDATE"));
    expect(decide).toContain("_expected_updated_at");
    expect(decide).toContain("_live_source_fp IS DISTINCT FROM _frozen_source_fp");
    expect(fn(fixes, "decide_place_fact_conflict_v1")).toContain("Uppdatera sidan");
  });

  test("äldre eller sämre källsvar ersätter inte bättre data", () => {
    const merge = fn(fixes, "merge_place_external_info_snapshot_v1");
    expect(merge).toContain("_fetched_at < _current.fetched_at");
    expect(merge).toContain("'stale', true");
    expect(merge).toContain("public.opening_hours_quality_v1(_opening_hours)");
  });

  test("fingeravtryck bortser från tidsstämplar och konflikter avslutas automatiskt", () => {
    const stable = fn(fixes, "place_quality_stable_json_v1");
    for (const key of ["enteredAt", "verifiedAt", "fetchedAt", "checkedAt", "expiresAt"]) {
      expect(stable).toContain(`'${key}'`);
    }
    expect(fn(fixes, "upsert_place_quality_candidate_v1")).toContain(
      "public.place_quality_details_fingerprint_v1(_details)",
    );
    expect(fn(fixes, "reconcile_place_shared_fact_v1")).toContain(
      "auto_resolve_matching_source_conflicts_v1(_place_id, _field, _source_fp)",
    );
  });

  test("rapporttext delas inte och tidigare delad text döljs igen", () => {
    expect(fn(fixes, "create_place_data_report_v2")).not.toContain("description_shared_at");
    expect(fn(fixes, "create_place_data_report_from_suggestion_v2")).not.toContain(
      "description_shared_at",
    );
    expect(fixes).toContain("SET description_shared_at = NULL");
  });

  test("återverifieringen räknar ställen, inte fält", () => {
    const complete = fn(fixes, "complete_place_reverification_v1");
    expect(complete).toContain("THEN 1 ELSE 0 END");
    expect(fn(fixes, "get_place_reverification_summary_v1")).toContain(
      "'improved', _run.improved,",
    );
  });

  test("varje ersatt eller ny funktion har uttryckliga behörigheter", () => {
    const names = [...fixes.matchAll(/CREATE OR REPLACE FUNCTION public\.([a-z0-9_]+)\(/g)].map(
      (match) => match[1],
    );
    expect(names.length).toBeGreaterThan(10);
    for (const name of new Set(names)) {
      expect(fixes).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\(`));
    }
  });
});
