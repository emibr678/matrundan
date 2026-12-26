// Gemensam tolkning av production-preflight-all.sql för kontraktskontrollen och
// körningen mot migrationsbyggd databas. Samlingsfilen får bara innehålla
// kommentarer, tomrader, `\set ON_ERROR_STOP on` och `\ir <fil>`. Varje
// fokuserad production-preflight-*.sql i katalogen ska inkluderas aktivt exakt
// en gång, så att en bortkommenterad eller borttagen del inte faller bort tyst.

import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

export const AGGREGATE_FILE = "production-preflight-all.sql";

export function focusedPreflightFiles(supabaseDir) {
  return readdirSync(supabaseDir)
    .filter(
      (name) =>
        name.startsWith("production-preflight") && name.endsWith(".sql") && name !== AGGREGATE_FILE,
    )
    .sort((left, right) => left.localeCompare(right));
}

export function parsePreflightAggregate(aggregate, expectedFiles) {
  const includes = [];
  const errors = [];

  aggregate.split("\n").forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("--") || /^\\set\s+ON_ERROR_STOP\s+on$/.test(line)) return;

    const include = line.match(/^\\ir\s+(\S+)$/)?.[1];
    if (include) {
      includes.push(include);
    } else {
      errors.push(
        `${AGGREGATE_FILE} rad ${index + 1} är inte en kommentar eller inkludering: ${line}`,
      );
    }
  });

  const expected = new Set(expectedFiles);
  const seen = new Set();
  for (const include of includes) {
    if (seen.has(include)) errors.push(`${AGGREGATE_FILE} inkluderar ${include} mer än en gång.`);
    if (!expected.has(include)) errors.push(`${AGGREGATE_FILE} inkluderar okänd fil ${include}.`);
    seen.add(include);
  }
  for (const file of expectedFiles) {
    if (!seen.has(file)) errors.push(`${AGGREGATE_FILE} saknar aktiv inkludering av ${file}.`);
  }
  if (expectedFiles.length === 0) errors.push("Det finns inga fokuserade preflightfiler.");

  return { includes, errors };
}

export function readPreflightAggregate(supabaseDir) {
  const expected = focusedPreflightFiles(supabaseDir);
  const aggregate = readFileSync(resolve(supabaseDir, AGGREGATE_FILE), "utf8");
  return { expected, ...parsePreflightAggregate(aggregate, expected) };
}
