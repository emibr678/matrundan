#!/usr/bin/env bun

import { existsSync, readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const FORMAT_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".css"]);
const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const ALTERNATE_LOCKFILES = [
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "yarn.lock",
];
const MAP_FILES = new Set([
  "src/components/matrundan/PlaceMap.tsx",
  "src/components/matrundan/MultiAreaPlaceMap.tsx",
  "src/components/matrundan/ExamplePlaceMap.tsx",
  "src/lib/matrundan/multi-area-map-data.ts",
  "src/lib/matrundan/maplibre-client.ts",
  "playwright.config.ts",
]);
// Kartans e2e-tester märks med taggen @karta i stället för att stå i listan,
// så att de följer med när filerna flyttas.
const MAP_TAG = "@karta";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? process.cwd(),
    encoding: "utf8",
    env: { ...process.env, ...options.env },
    stdio: options.capture ? "pipe" : "inherit",
  });

  if (result.error) throw result.error;
  if (result.status !== 0 && !options.allowFailure) {
    if (options.capture) {
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
    }
    process.exit(result.status ?? 1);
  }

  return result;
}

function capture(command, args, allowFailure = false) {
  const result = run(command, args, { capture: true, allowFailure });
  return result.status === 0 ? result.stdout.trim() : "";
}

function git(args, allowFailure = false) {
  return capture("git", args, allowFailure);
}

function lines(value) {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

function repositoryRoot() {
  const root = git(["rev-parse", "--show-toplevel"], true);
  return root || process.cwd();
}

const root = repositoryRoot();
process.chdir(root);

const packageJson = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const packageManagerMatch = /^bun@(\d+\.\d+\.\d+)$/.exec(packageJson.packageManager ?? "");
const expectedBunVersion = packageManagerMatch?.[1] ?? null;

function validCommit(candidate) {
  if (!candidate) return false;
  const result = spawnSync("git", ["cat-file", "-e", `${candidate}^{commit}`], {
    cwd: root,
    stdio: "ignore",
  });
  return result.status === 0;
}

function resolveBase(explicitBase) {
  const candidates = [
    explicitBase,
    process.env.MATRUNDAN_BASE_SHA,
    git(["merge-base", "HEAD", "origin/main"], true),
    git(["rev-parse", "HEAD^"], true),
  ];

  return candidates.find(validCommit) ?? null;
}

// CI classification includes removed files and the old name of a rename, so a
// change that only deletes a migration or test still runs the job that checks
// it. Formatting and linting only see files that still exist.
function collectChangedFiles(explicitBase, { includeRemoved = false } = {}) {
  const files = new Set();
  const base = resolveBase(explicitBase);
  const diff = includeRemoved
    ? ["diff", "--name-only", "--no-renames", "--diff-filter=ACMRD"]
    : ["diff", "--name-only", "--diff-filter=ACMR"];

  if (base) {
    lines(git([...diff, base, "HEAD"], true)).forEach((file) => files.add(file));
  }

  lines(git(diff, true)).forEach((file) => files.add(file));
  lines(git([...diff.slice(0, 1), "--cached", ...diff.slice(1)], true)).forEach((file) =>
    files.add(file),
  );
  lines(git(["ls-files", "--others", "--exclude-standard"], true)).forEach((file) =>
    files.add(file),
  );

  return [...files]
    .filter((file) => includeRemoved || existsSync(resolve(root, file)))
    .sort((left, right) => left.localeCompare(right));
}

function isFormatFile(file) {
  return FORMAT_EXTENSIONS.has(extname(file));
}

function isCodeFile(file) {
  return CODE_EXTENSIONS.has(extname(file));
}

function isUiFile(file) {
  return (
    file.startsWith("src/components/") ||
    file.startsWith("src/routes/") ||
    file.startsWith("tests/e2e/") ||
    file === "playwright.config.ts" ||
    (file.startsWith("src/") && (file.endsWith(".tsx") || file.endsWith(".css")))
  );
}

function isBrowserFile(file) {
  return (
    isUiFile(file) ||
    file === ".github/workflows/ci.yml" ||
    file === ".github/actions/setup-ci/action.yml"
  );
}

function isMapFile(file, base) {
  if (MAP_FILES.has(file)) return true;
  if (!file.startsWith("tests/e2e/") || !file.endsWith(".spec.ts")) return false;
  const tagged = (text) => text.includes(`"${MAP_TAG}"`);
  // Även basversionen räknas, så att en borttagen spec eller tagg fortfarande
  // kör kartproven.
  if (existsSync(file) && tagged(readFileSync(file, "utf8"))) return true;
  return Boolean(base) && tagged(git(["show", `${base}:${file}`], true));
}

// The OSM index is maintained by Python and SQL outside the Supabase migration
// flow, so its PostGIS contracts run whenever this code or the CI job changes.
const OSM_INDEX_FILES = new Set([
  "scripts/osm-index-maintenance-512.py",
  "scripts/osm-index-maintenance-512.sql",
  "scripts/osm-index-maintenance-512-test.py",
  "scripts/osm-index-production-529.py",
  "scripts/osm-index-snapshot-512.py",
  "scripts/osm-index-snapshot-512-test.py",
  "scripts/diagnostics/osm-staging-prepare-516.py",
  "scripts/diagnostics/osm-staging-upload-516.py",
  "scripts/diagnostics/osm-staging-smoke-516.sql",
  "scripts/diagnostics/osm-search-v2-smoke-512.sql",
  ".github/workflows/osm-index-staging-maintenance-512.yml",
  ".github/workflows/osm-index-production-maintenance-529.yml",
  ".github/workflows/ci.yml",
]);

function isOsmIndexFile(file) {
  return OSM_INDEX_FILES.has(file);
}

function isDatabaseFile(file) {
  return (
    file.startsWith("supabase/migrations/") ||
    file.startsWith("supabase/tests/") ||
    file.startsWith("supabase/production-preflight") ||
    file.startsWith("tests/contract/") ||
    file === "src/lib/matrundan/read-model-schema.ts" ||
    file === "src/lib/matrundan/read-model-version.ts" ||
    file === "src/lib/matrundan/practical-info.ts" ||
    file === "supabase/config.toml" ||
    file === "src/integrations/supabase/types.ts" ||
    file === "scripts/supabase-types.sh" ||
    file === "scripts/production-preflight-check.mjs" ||
    file === "scripts/production-preflight-parts.mjs" ||
    file === "scripts/repo-tools.mjs" ||
    file === ".github/workflows/ci.yml" ||
    file === "scripts/place-identity-race.sh" ||
    file === "scripts/shared-place-fact-race.sh" ||
    file === "scripts/occasion-classification-race.sh"
  );
}

function classify(files, base = null) {
  return {
    all: files,
    format: files.filter(isFormatFile),
    code: files.filter(isCodeFile),
    ui: files.filter(isUiFile),
    browser: files.filter(isBrowserFile),
    map: files.filter((file) => isMapFile(file, base)),
    database: files.filter(isDatabaseFile),
    osmIndex: files.filter(isOsmIndexFile),
    migrations: files.filter((file) => file.startsWith("supabase/migrations/")),
    workflows: files.filter((file) => file.startsWith(".github/workflows/")),
    dependencies: files.filter((file) => file === "package.json" || file === "bun.lock"),
  };
}

function printFiles(files) {
  if (files.length > 0) process.stdout.write(`${files.join("\n")}\n`);
}

function runForFiles(command, prefixArgs, files, emptyMessage) {
  if (files.length === 0) {
    console.log(emptyMessage);
    return;
  }
  run(command, [...prefixArgs, ...files]);
}

function doctor() {
  const errors = [];
  const warnings = [];
  const actualBunVersion = process.versions.bun ?? null;
  const branch = git(["branch", "--show-current"], true) || "frånkopplad HEAD";
  const status = lines(git(["status", "--porcelain"], true));

  if (!expectedBunVersion) {
    errors.push('package.json måste ange ett exakt "packageManager": "bun@x.y.z".');
  } else if (actualBunVersion !== expectedBunVersion) {
    errors.push(
      `Bun ${expectedBunVersion} krävs, men ${actualBunVersion ?? "ingen Bun-runtime"} körs.`,
    );
  }

  if (!existsSync(resolve(root, "bun.lock"))) errors.push("bun.lock saknas.");
  if (!existsSync(resolve(root, "node_modules"))) {
    errors.push("node_modules saknas. Kör bash scripts/bootstrap-agent.sh.");
  }

  for (const lockfile of ALTERNATE_LOCKFILES) {
    if (existsSync(resolve(root, lockfile))) {
      errors.push(`Otillåten alternativ lockfil hittades: ${lockfile}.`);
    }
  }

  if (!existsSync(resolve(root, ".git"))) warnings.push("Ingen lokal .git-katalog hittades.");
  if (status.length > 0) {
    warnings.push(`Arbetsytan har ${status.length} ändrad eller otrackad fil.`);
  }

  console.log("Matrundan doctor");
  console.log(`- repo: ${root}`);
  console.log(`- branch: ${branch}`);
  console.log(
    `- Bun: ${actualBunVersion ?? "saknas"} (förväntad ${expectedBunVersion ?? "ogiltig"})`,
  );
  console.log(
    `- beroenden: ${existsSync(resolve(root, "node_modules")) ? "installerade" : "saknas"}`,
  );
  console.log(`- arbetsyta: ${status.length === 0 ? "ren" : `${status.length} ändring(ar)`}`);

  warnings.forEach((warning) => console.warn(`Varning: ${warning}`));
  errors.forEach((error) => console.error(`Fel: ${error}`));

  if (errors.length > 0) process.exit(1);
}

function readBasePackage(base) {
  if (!base) return null;
  const raw = git(["show", `${base}:package.json`], true);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function guardTooling(explicitBase) {
  const base = resolveBase(explicitBase);
  const changed = classify(collectChangedFiles(base));
  const changedSet = new Set(changed.all);
  const basePackage = readBasePackage(base);

  if (changedSet.has("bun.lock") && !changedSet.has("package.json")) {
    console.error("bun.lock har ändrats utan package.json. Återställ oavsiktlig lockfilsdrift.");
    process.exit(1);
  }

  if (basePackage && changedSet.has("package.json")) {
    const before = JSON.stringify({
      dependencies: basePackage.dependencies ?? {},
      devDependencies: basePackage.devDependencies ?? {},
    });
    const after = JSON.stringify({
      dependencies: packageJson.dependencies ?? {},
      devDependencies: packageJson.devDependencies ?? {},
    });

    if (before !== after && !changedSet.has("bun.lock")) {
      console.error("Beroenden har ändrats i package.json utan motsvarande bun.lock-ändring.");
      process.exit(1);
    }
  }

  if (changed.workflows.length > 0) {
    console.warn(`Workflowändringar kräver uttrycklig granskning: ${changed.workflows.join(", ")}`);
  }

  console.log("Verktygs- och lockfilsskydd godkänt.");
}

function formatChanged(checkOnly, explicitBase) {
  const files = classify(collectChangedFiles(explicitBase)).format;
  runForFiles(
    "bunx",
    ["prettier", checkOnly ? "--check" : "--write"],
    files,
    "Inga ändrade filer stöds av Prettier.",
  );
}

function lintChanged(explicitBase) {
  const files = classify(collectChangedFiles(explicitBase)).code;
  runForFiles("bunx", ["eslint"], files, "Inga ändrade kodfiler behöver ESLint.");
}

function verifyChanged(explicitBase) {
  doctor();
  guardTooling(explicitBase);
  formatChanged(true, explicitBase);
  lintChanged(explicitBase);
  run("bun", ["run", "test:unit"]);
  run("bun", ["run", "typecheck"]);
  run("bun", ["run", "build"]);
}

function verifyAgent(explicitBase) {
  verifyChanged(explicitBase);
  const changed = classify(collectChangedFiles(explicitBase), resolveBase(explicitBase));

  if (changed.ui.length > 0) {
    run("bun", ["run", "test:mobile"]);
  } else {
    console.log("Browserkontroll behövs inte: inga UI-filer har ändrats.");
  }

  if (changed.map.length > 0) {
    if (process.env.MATRUNDAN_VERIFY_WEBKIT === "1") {
      run("bun", ["run", "test:map:cross-browser"]);
    } else {
      console.log(
        "Kartans WebKit/desktop-matris körs av redo-CI. Sätt MATRUNDAN_VERIFY_WEBKIT=1 för lokal körning.",
      );
    }
  }
}

function ciFlags(explicitBase) {
  const base = resolveBase(explicitBase);
  const changed = classify(collectChangedFiles(base, { includeRemoved: true }), base);
  const bool = (value) => (value ? "true" : "false");

  console.log(`base_sha=${base ?? ""}`);
  console.log(`has_format=${bool(changed.format.length > 0)}`);
  console.log(`has_code=${bool(changed.code.length > 0)}`);
  console.log(`has_ui=${bool(changed.ui.length > 0)}`);
  console.log(`has_browser=${bool(changed.browser.length > 0)}`);
  console.log(`has_map=${bool(changed.map.length > 0)}`);
  console.log(`has_db=${bool(changed.database.length > 0)}`);
  console.log(`has_osm_index=${bool(changed.osmIndex.length > 0)}`);
  console.log(`has_migrations=${bool(changed.migrations.length > 0)}`);
  console.log(`has_workflow=${bool(changed.workflows.length > 0)}`);
  console.log(`has_dependencies=${bool(changed.dependencies.length > 0)}`);
}

const [command = "help", ...args] = process.argv.slice(2);
const explicitBase = args.find((arg) => !arg.startsWith("--"));

switch (command) {
  case "doctor":
    doctor();
    break;
  case "changed-files": {
    const group = args.find((arg) => ["all", "format", "code", "ui", "map"].includes(arg)) ?? "all";
    printFiles(classify(collectChangedFiles(explicitBase))[group]);
    break;
  }
  case "format-changed":
    formatChanged(args.includes("--check"), explicitBase);
    break;
  case "lint-changed":
    lintChanged(explicitBase);
    break;
  case "guard-tooling":
    guardTooling(explicitBase);
    break;
  case "verify-changed":
    verifyChanged(explicitBase);
    break;
  case "verify-agent":
    verifyAgent(explicitBase);
    break;
  case "ci-flags":
    ciFlags(explicitBase);
    break;
  default:
    console.log(
      `Användning: bun scripts/repo-tools.mjs <kommando>\n\nKommandon:\n  doctor\n  changed-files [all|format|code|ui|map]\n  format-changed [--check]\n  lint-changed\n  guard-tooling\n  verify-changed\n  verify-agent\n  ci-flags`,
    );
    if (command !== "help") process.exit(1);
}
