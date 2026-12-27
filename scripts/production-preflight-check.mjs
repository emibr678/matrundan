#!/usr/bin/env bun

// Kör den samlade produktionspreflighten mot en lokal engångsdatabas, del för
// del i den ordning production-preflight-all.sql inkluderar dem. Samlingsfilen
// tolkas som i preflight-contract-check.mjs: varje fokuserad del ska vara
// aktivt inkluderad och inga andra körbara rader får finnas. Varje del ska ge
// minst en kontroll, och varje rad ska vara exakt `namn|t`. Allt annat räknas
// som fel: falskt eller NULL-resultat, saknat namn, fel antal fält, en del utan
// kontroller och SQL-fel.

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { readPreflightAggregate } from "./production-preflight-parts.mjs";

const supabaseDir = resolve(process.env.MATRUNDAN_PREFLIGHT_DIR ?? "supabase");
// Bara porten kan väljas; värden är alltid loopback.
const port = process.env.MATRUNDAN_PREFLIGHT_DB_PORT ?? "54322";

if (!/^[0-9]{2,5}$/.test(port)) {
  console.error("Preflightkörningen kräver en lokal engångsdatabas; ange bara ett portnummer.");
  process.exit(2);
}
const databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`;

const { includes: parts, errors } = readPreflightAggregate(supabaseDir);
const failures = [...errors];
let passed = 0;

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
