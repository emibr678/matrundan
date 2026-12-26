#!/usr/bin/env bun

// Kör den samlade produktionspreflighten mot en lokal engångsdatabas, del för
// del i den ordning production-preflight-all.sql inkluderar dem. Varje del ska
// ge minst en kontroll, och varje rad ska vara exakt `namn|t`. Allt annat
// räknas som fel: falskt eller NULL-resultat, saknat namn, fel antal fält, en
// del utan kontroller och SQL-fel.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const supabaseDir = resolve(process.env.MATRUNDAN_PREFLIGHT_DIR ?? "supabase");
const databaseUrl =
  process.env.MATRUNDAN_PREFLIGHT_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

if (!/^postgresql:\/\/[^@]+@(127\.0\.0\.1|localhost):/.test(databaseUrl)) {
  console.error("Preflightkörningen kräver en lokal engångsdatabas byggd från migrationerna.");
  process.exit(2);
}

const aggregate = readFileSync(resolve(supabaseDir, "production-preflight-all.sql"), "utf8");
const parts = aggregate
  .split("\n")
  .map((line) => line.match(/^\\ir\s+(\S+)\s*$/)?.[1])
  .filter(Boolean);

const failures = [];
let passed = 0;

if (parts.length === 0) {
  failures.push("production-preflight-all.sql inkluderar inga delar");
}

for (const part of parts) {
  const result = spawnSync(
    "psql",
    [
      databaseUrl,
      "-X",
      "--no-psqlrc",
      "--tuples-only",
      "--no-align",
      "--field-separator=|",
      "--set",
      "ON_ERROR_STOP=1",
      "-f",
      resolve(supabaseDir, part),
    ],
    { encoding: "utf8" },
  );

  if (result.status !== 0) {
    const detail = (result.stderr || result.error?.message || "").trim().split("\n")[0];
    failures.push(`${part}: SQL-fel${detail ? ` (${detail})` : ""}`);
    continue;
  }

  const rows = result.stdout.split("\n").filter((line) => line !== "");
  if (rows.length === 0) {
    failures.push(`${part}: gav inga kontroller`);
    continue;
  }

  for (const row of rows) {
    const fields = row.split("|");
    const name = fields[0]?.trim() ?? "";
    if (fields.length === 2 && name !== "" && fields[1] === "t") {
      passed += 1;
    } else if (fields.length === 2 && name !== "") {
      failures.push(`${part}: ${name} är ${fields[1] === "f" ? "falsk" : "inte sann"}`);
    } else {
      failures.push(`${part}: ogiltig rad "${row}"`);
    }
  }
}

if (failures.length > 0) {
  console.error(`Produktionspreflighten har ${failures.length} fel:`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `Produktionspreflight: ${passed} kontroller i ${parts.length} delar godkända mot migrationsbyggd databas.`,
);
