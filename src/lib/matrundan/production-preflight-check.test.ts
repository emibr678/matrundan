import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

// Kör preflightskriptet med en psql-stubbe som skriver ut delfilens innehåll.
// En delfil som innehåller EXIT= simulerar ett SQL-fel.
const script = resolve(import.meta.dir, "../../../scripts/production-preflight-check.mjs");
const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

function runPreflight(
  parts: Record<string, string>,
  options: { include?: string[]; databaseUrl?: string } = {},
) {
  const directory = mkdtempSync(join(tmpdir(), "preflight-check-"));
  directories.push(directory);
  const supabaseDir = join(directory, "supabase");
  const binDir = join(directory, "bin");
  mkdirSync(supabaseDir);
  mkdirSync(binDir);

  const include = options.include ?? Object.keys(parts);
  writeFileSync(
    join(supabaseDir, "production-preflight-all.sql"),
    `\\set ON_ERROR_STOP on\n\n${include.map((part) => `\\ir ${part}`).join("\n")}\n`,
  );
  for (const [part, output] of Object.entries(parts)) {
    writeFileSync(join(supabaseDir, part), output);
  }
  writeFileSync(
    join(binDir, "psql"),
    '#!/usr/bin/env bash\nfile="${@: -1}"\nif grep -q "^EXIT=" "$file"; then echo "ERROR:  syntax error" >&2; exit 3; fi\ncat "$file"\n',
  );
  chmodSync(join(binDir, "psql"), 0o755);

  const env: Record<string, string> = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH ?? ""}`,
    MATRUNDAN_PREFLIGHT_DIR: supabaseDir,
  };
  if (options.databaseUrl) env.MATRUNDAN_PREFLIGHT_DATABASE_URL = options.databaseUrl;

  const result = spawnSync("bun", [script], { encoding: "utf8", env });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe("produktionspreflighten mot migrationsbyggd databas", () => {
  test("godkänner när varje del ger enbart sanna, namngivna kontroller", () => {
    const result = runPreflight({
      "production-preflight-a.sql": "a:first|t\na:second|t\n",
      "production-preflight-b.sql": "b:only|t\n",
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("3 kontroller i 2 delar godkända");
  });

  test.each([
    ["falskt resultat", "a:check|f\n", "a:check är falsk"],
    ["NULL-resultat", "a:check|\n", "a:check är inte sann"],
    ["extra fält", "a:check|f|extra\n", 'ogiltig rad "a:check|f|extra"'],
    ["saknat namn", "|t\n", 'ogiltig rad "|t"'],
    ["en enda kolumn", "t\n", 'ogiltig rad "t"'],
    ["SQL-fel", "EXIT=3\n", "SQL-fel (ERROR:  syntax error)"],
    ["del utan kontroller", "\n", "gav inga kontroller"],
  ])("underkänner %s", (_label, output, message) => {
    const result = runPreflight({
      "production-preflight-a.sql": output,
      "production-preflight-b.sql": "b:only|t\n",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`production-preflight-a.sql: ${message}`);
  });

  test("redovisar alla fel och inte bara det första", () => {
    const result = runPreflight({
      "production-preflight-a.sql": "a:one|f\na:two|t\n",
      "production-preflight-b.sql": "b:three|\n",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("har 2 fel");
    expect(result.stderr).toContain("a:one är falsk");
    expect(result.stderr).toContain("b:three är inte sann");
  });

  test("underkänner en samlad preflight utan delar", () => {
    const result = runPreflight({}, { include: [] });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("inkluderar inga delar");
  });

  test("vägrar köra mot en databas som inte är lokal", () => {
    const result = runPreflight(
      { "production-preflight-a.sql": "a:check|t\n" },
      { databaseUrl: "postgresql://postgres:secret@db.example.com:5432/postgres" },
    );

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("lokal engångsdatabas");
  });
});
