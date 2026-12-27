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

function aggregateOf(includes: string[], extra = "") {
  return `-- Samlad preflight\n\\set ON_ERROR_STOP on\n\n${includes.map((part) => `\\ir ${part}`).join("\n")}\n${extra}`;
}

function runPreflight(
  parts: Record<string, string>,
  options: { aggregate?: string; port?: string } = {},
) {
  const directory = mkdtempSync(join(tmpdir(), "preflight-check-"));
  directories.push(directory);
  const supabaseDir = join(directory, "supabase");
  const binDir = join(directory, "bin");
  mkdirSync(supabaseDir);
  mkdirSync(binDir);

  writeFileSync(
    join(supabaseDir, "production-preflight-all.sql"),
    options.aggregate ?? aggregateOf(Object.keys(parts)),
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
  if (options.port) env.MATRUNDAN_PREFLIGHT_DB_PORT = options.port;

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

  test("underkänner när det inte finns några delar", () => {
    const result = runPreflight({}, { aggregate: aggregateOf([]) });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("inga fokuserade preflightfiler");
  });

  const parts = {
    "production-preflight-a.sql": "a:check|t\n",
    "production-preflight-b.sql": "b:check|t\n",
  };

  test.each([
    [
      "en bortkommenterad del",
      aggregateOf(["production-preflight-a.sql"], "-- \\ir production-preflight-b.sql\n"),
      "saknar aktiv inkludering av production-preflight-b.sql",
    ],
    [
      "en del som saknas i samlingsfilen",
      aggregateOf(["production-preflight-a.sql"]),
      "saknar aktiv inkludering av production-preflight-b.sql",
    ],
    [
      "SQL direkt i samlingsfilen",
      aggregateOf(Object.keys(parts), "SELECT 'x:check', true;\n"),
      "rad 6 är inte en kommentar eller inkludering",
    ],
    [
      "en del som inkluderas två gånger",
      aggregateOf([...Object.keys(parts), "production-preflight-a.sql"]),
      "inkluderar production-preflight-a.sql mer än en gång",
    ],
    [
      "en okänd fil",
      aggregateOf([...Object.keys(parts), "annan.sql"]),
      "inkluderar okänd fil annan.sql",
    ],
  ])("underkänner %s även när övriga delar är gröna", (_label, aggregate, message) => {
    const result = runPreflight(parts, { aggregate });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
  });

  test("tillåter kommentarer och tomrader i samlingsfilen", () => {
    const result = runPreflight(parts, {
      aggregate: aggregateOf(Object.keys(parts), "\n  -- kommentar\n\n"),
    });

    expect(result.status).toBe(0);
  });

  test("vägrar köra mot något annat än en lokal port", () => {
    const result = runPreflight(
      { "production-preflight-a.sql": "a:check|t\n" },
      { port: "5432@db.example.com:5432" },
    );

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("lokal engångsdatabas");
  });
});
