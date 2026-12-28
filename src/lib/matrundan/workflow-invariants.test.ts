import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

// Invariantvakter för GitHub Actions enligt docs/testing.md: pinnade actions,
// GitHub-hostad runner och grindarna kring staging- och produktionshemligheter.
// Kontrollerna läser den parsade konfigurationen, och grindstegens skript körs
// med påhittade värden så att det syns att villkoret faktiskt stoppar körningen.

type Step = {
  name?: string;
  uses?: string;
  run?: string;
  if?: string | boolean;
  with?: Record<string, unknown>;
  "continue-on-error"?: unknown;
};
type Job = {
  "runs-on"?: unknown;
  uses?: string;
  if?: string;
  needs?: string | string[];
  environment?: string | { name?: string };
  steps?: Step[];
};
type Workflow = {
  on?: Record<string, unknown> | string | string[];
  env?: Record<string, string>;
  jobs: Record<string, Job>;
};
type CompositeAction = { runs?: { steps?: Step[] } };

const root = process.cwd();
const workflowDirectory = resolve(root, ".github/workflows");
const actionDirectory = resolve(root, ".github/actions");

function parseYaml<T>(path: string): T {
  return Bun.YAML.parse(readFileSync(path, "utf8")) as T;
}

const workflowFiles = readdirSync(workflowDirectory)
  .filter((file) => file.endsWith(".yml") || file.endsWith(".yaml"))
  .sort();
const workflows = Object.fromEntries(
  workflowFiles.map((file) => [file, parseYaml<Workflow>(join(workflowDirectory, file))]),
);
const actionFiles = readdirSync(actionDirectory)
  .map((name) => join(actionDirectory, name, "action.yml"))
  .filter((path) => existsSync(path))
  .sort();

function jobsOf(file: string) {
  return Object.entries(workflows[file].jobs);
}

function environmentOf(job: Job): string | undefined {
  return typeof job.environment === "string" ? job.environment : job.environment?.name;
}

function needsOf(job: Job): string[] {
  if (!job.needs) return [];
  return Array.isArray(job.needs) ? job.needs : [job.needs];
}

function triggersOf(workflow: Workflow): string[] {
  const on = workflow.on;
  if (!on) return [];
  if (typeof on === "string") return [on];
  return Array.isArray(on) ? on : Object.keys(on);
}

function stepIndex(job: Job, name: string): number {
  const index = (job.steps ?? []).findIndex((step) => step.name === name);
  expect(index, `steget "${name}" saknas`).toBeGreaterThan(-1);
  return index;
}

const MAIN_GUARD = "github.ref == 'refs/heads/main'";

/** Villkorets delar som alla måste vara sanna, alltså `&&` utanför parenteser. */
function topLevelConjuncts(condition: string): string[] {
  const terms: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < condition.length; index += 1) {
    const char = condition[index];
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (depth === 0 && condition.startsWith("||", index)) return [];
    if (depth === 0 && condition.startsWith("&&", index)) {
      terms.push(condition.slice(start, index).trim());
      start = index + 2;
    }
  }
  terms.push(condition.slice(start).trim());
  return terms;
}

/** Ett jobb når produktionsmiljön bara från main, direkt eller via ett jobb det väntar på. */
function onlyRunsFromMain(file: string, jobName: string, seen = new Set<string>()): boolean {
  const job = workflows[file].jobs[jobName];
  if (seen.has(jobName) || !job) return false;
  seen.add(jobName);
  const condition = String(job.if ?? "");
  if (topLevelConjuncts(condition).includes(MAIN_GUARD)) return true;
  if (/\b(always|failure|cancelled)\(\)/.test(condition)) return false;
  return needsOf(job).some((need) => onlyRunsFromMain(file, need, seen));
}

/** Steg som får köras trots att ett tidigare steg har stoppat jobbet. */
function isRemovalOnlyCleanup(step: Step): boolean {
  const command = (step.run ?? "").replace(/\\\n/g, " ").trim();
  return command.startsWith("rm -f ") && !/[;&|`\n]|\$\(/.test(command);
}

function expectNothingRunsPastGuard(job: Job, guardIndex: number) {
  for (const step of (job.steps ?? []).slice(guardIndex + 1)) {
    expect(step["continue-on-error"], `${step.name} får inte fortsätta efter fel`).toBeUndefined();
    const condition = String(step.if ?? "");
    if (/\b(always|failure|cancelled)\(\)/.test(condition)) {
      expect(isRemovalOnlyCleanup(step), `${step.name} körs efter ett stopp`).toBe(true);
    }
  }
}

const scratch = mkdtempSync(join(tmpdir(), "matrundan-workflow-gate-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

// Påhittade git och node: git svarar med en given commit och node noterar bara
// att skriptet kom förbi bash-grindarna.
writeFileSync(
  join(scratch, "git"),
  '#!/usr/bin/env bash\nif [[ "$1" == "rev-parse" ]]; then echo "$STUB_GIT_SHA"; fi\nexit 0\n',
);
writeFileSync(
  join(scratch, "node"),
  '#!/usr/bin/env bash\ncat >/dev/null\ntouch "$STUB_REACHED"\nexit 0\n',
);
chmodSync(join(scratch, "git"), 0o755);
chmodSync(join(scratch, "node"), 0o755);

let runCounter = 0;
function runGuard(
  step: Step,
  env: Record<string, string>,
  expressions: Record<string, string> = {},
): { exitCode: number; reachedNode: boolean; stderr: string } {
  const script = (step.run ?? "").replace(/\$\{\{\s*([^}]+?)\s*\}\}/g, (_, expression: string) => {
    if (!(expression in expressions)) throw new Error(`Okänt uttryck i grindsteget: ${expression}`);
    return expressions[expression];
  });
  const reached = join(scratch, `reached-${++runCounter}`);
  const result = spawnSync("bash", ["-c", script], {
    encoding: "utf8",
    env: {
      PATH: `${scratch}:${process.env.PATH ?? ""}`,
      STUB_REACHED: reached,
      ...env,
    },
  });
  return { exitCode: result.status ?? -1, reachedNode: existsSync(reached), stderr: result.stderr };
}

const SHA = "0123456789abcdef0123456789abcdef01234567";
const OTHER_SHA = "fedcba9876543210fedcba9876543210fedcba98";

describe("leveranskedjan i GitHub Actions", () => {
  const usesTargets = [
    ...workflowFiles.flatMap((file) =>
      jobsOf(file).flatMap(([name, job]) => [
        ...(job.uses ? [{ where: `${file}:${name}`, target: job.uses }] : []),
        ...(job.steps ?? [])
          .filter((step) => step.uses)
          .map((step) => ({ where: `${file}:${name}`, target: step.uses as string })),
      ]),
    ),
    ...actionFiles.flatMap((path) =>
      (parseYaml<CompositeAction>(path).runs?.steps ?? [])
        .filter((step) => step.uses)
        .map((step) => ({ where: relative(root, path), target: step.uses as string })),
    ),
  ];

  test("varje extern action är pinnad till en fullständig commit-SHA", () => {
    expect(usesTargets.length).toBeGreaterThan(20);
    for (const { where, target } of usesTargets) {
      if (target.startsWith("./")) continue;
      expect(target, `${where} pinnar inte ${target}`).toMatch(/^[^@\s]+@[0-9a-f]{40}$/);
    }
  });

  test("varje jobb kör på GitHub-hostad ubuntu-24.04", () => {
    for (const file of workflowFiles) {
      for (const [name, job] of jobsOf(file)) {
        if (job.uses) continue;
        expect(job["runs-on"], `${file}:${name}`).toBe("ubuntu-24.04");
      }
    }
  });
});

describe("hemligheter för produktion och staging", () => {
  test("ett jobb i produktionsmiljön kan bara köras från main", () => {
    const productionJobs = workflowFiles.flatMap((file) =>
      jobsOf(file)
        .filter(([, job]) => {
          const environment = environmentOf(job);
          return environment === "production" || environment?.includes("${{");
        })
        .map(([name]) => ({ file, name })),
    );
    expect(productionJobs.length).toBeGreaterThan(5);
    for (const { file, name } of productionJobs) {
      expect(onlyRunsFromMain(file, name), `${file}:${name}`).toBe(true);
    }
  });

  test("bara jobb i produktionsmiljön rör Worker-miljön prod", () => {
    for (const file of workflowFiles) {
      for (const [name, job] of jobsOf(file)) {
        const touchesProd = (job.steps ?? []).some((step) =>
          /--env[ =]prod\b/.test(step.run ?? ""),
        );
        if (touchesProd) expect(environmentOf(job), `${file}:${name}`).toBe("production");
      }
    }
  });

  test("diagnostiksidan och kartkroken byggs bara in i e2e-bygget", () => {
    // VITE_MATRUNDAN_E2E_HARNESS sätts av scripts/e2e-build-server.mjs. Ingen workflow
    // och inget byggskript som staging och produktion använder får sätta den.
    for (const file of workflowFiles) {
      expect(JSON.stringify(workflows[file]), file).not.toContain("VITE_MATRUNDAN_E2E_HARNESS");
    }
    const { scripts } = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    for (const name of ["build", "cloudflare:build"]) {
      expect(scripts[name], name).not.toContain("VITE_MATRUNDAN_E2E_HARNESS");
    }
  });

  test("migrationer appliceras bara i det godkända stagingflödet", () => {
    const applying: string[] = [];
    for (const file of workflowFiles) {
      for (const [name, job] of jobsOf(file)) {
        for (const step of job.steps ?? []) {
          const run = step.run ?? "";
          expect(run, `${file}:${name}`).not.toMatch(/\bdb\s+push\b|\bmigration\s+up\b|--linked/);
          if (
            run.includes("/database/migrations") &&
            /method:\s*'(POST|PUT|PATCH|DELETE)'/.test(run)
          ) {
            applying.push(`${file}:${name}:${step.name}`);
          }
        }
      }
    }
    expect(applying).toEqual([
      "staging-db-apply.yml:apply:Apply only missing approved migrations and verify history",
    ]);
  });

  test("stagingdatabasens beredskapskontroll i CI bara läser", () => {
    const job = workflows["ci.yml"].jobs.staging_db_readiness;
    expect(environmentOf(job)).toBe("staging");
    for (const step of job.steps ?? []) {
      expect(step.run ?? "", String(step.name)).not.toMatch(/method:\s*'(POST|PUT|PATCH|DELETE)'/);
    }
  });

  test("agentdispatchern lyder bara repoägaren och startar inga produktionsflöden", () => {
    const workflow = workflows["agent-operations.yml"];
    const [[, job]] = Object.entries(workflow.jobs);
    expect(triggersOf(workflow)).toEqual(["issue_comment"]);
    expect(job.if).toContain("github.event.comment.author_association == 'OWNER'");
    expect(job.if).toContain("github.event.comment.user.login == github.repository_owner");
    const dispatched = new Set(
      (job.steps ?? []).flatMap((step) => (step.run ?? "").match(/[a-z0-9-]+\.ya?ml/g) ?? []),
    );
    expect([...dispatched].sort()).toEqual([
      "agent-fast-verify.yml",
      "public-readiness.yml",
      "staging-db-apply.yml",
    ]);
  });
});

describe("Staging database apply", () => {
  const workflow = workflows["staging-db-apply.yml"];
  const job = workflow.jobs.apply;
  const guardIndex = stepIndex(job, "Guard exact open PR, head SHA, approval and candidate checks");
  const guard = (job.steps ?? [])[guardIndex];
  const env = {
    CONFIRMATION: "APPLY_STAGING_DB",
    TARGET_SHA: SHA,
    PR_NUMBER: "606",
    BRANCH: "claude/exempel",
    STUB_GIT_SHA: SHA,
  };

  test("startas bara för hand, i stagingmiljön, med exakt den godkända committen utcheckad", () => {
    expect(triggersOf(workflow)).toEqual(["workflow_dispatch"]);
    const inputs = (
      workflow.on as { workflow_dispatch: { inputs: Record<string, { required?: boolean }> } }
    ).workflow_dispatch.inputs;
    for (const input of ["branch", "expected_sha", "pr_number", "confirmation"]) {
      expect(inputs[input]?.required, input).toBe(true);
    }
    expect(environmentOf(job)).toBe("staging");
    expect(workflow.env?.CONFIRMATION).toBe("${{ inputs.confirmation }}");
    expect(workflow.env?.TARGET_SHA).toBe("${{ inputs.expected_sha }}");
    const checkout = (job.steps ?? []).find((step) => step.uses?.startsWith("actions/checkout@"));
    expect(checkout?.with?.ref).toBe("${{ inputs.expected_sha }}");
  });

  test("grinden kommer före migrationerna och inget steg kör förbi den", () => {
    const applyIndex = stepIndex(job, "Apply only missing approved migrations and verify history");
    expect(guardIndex).toBeLessThan(applyIndex);
    expectNothingRunsPastGuard(job, guardIndex);
  });

  test("grinden stoppar utan exakt bekräftelse, giltig SHA och rätt utcheckad commit", () => {
    expect(runGuard(guard, env).reachedNode).toBe(true);
    for (const wrong of [
      { CONFIRMATION: "apply_staging_db" },
      { CONFIRMATION: "" },
      { TARGET_SHA: "0123456" },
      { PR_NUMBER: "0" },
      { STUB_GIT_SHA: OTHER_SHA },
    ]) {
      const result = runGuard(guard, { ...env, ...wrong });
      expect(result.exitCode, JSON.stringify(wrong)).not.toBe(0);
      expect(result.reachedNode, JSON.stringify(wrong)).toBe(false);
    }
  });
});

describe("produktionens preflight och publicering", () => {
  const preflightWorkflow = workflows["cloudflare-prod-preflight.yml"];
  const preflight = preflightWorkflow.jobs.preflight;
  const publishWorkflow = workflows["cloudflare-prod-publish.yml"];
  const publish = publishWorkflow.jobs.publish;
  const preflightGuardIndex = stepIndex(preflight, "Guard trusted ref and current main");
  const publishGuardIndex = stepIndex(
    publish,
    "Guard explicit publication approval and current main",
  );
  const main = { GITHUB_REF: "refs/heads/main", GITHUB_SHA: SHA, STUB_GIT_SHA: SHA };

  test("startas bara för hand och kör grinden direkt efter utcheckningen", () => {
    expect(triggersOf(preflightWorkflow)).toEqual(["workflow_dispatch"]);
    expect(triggersOf(publishWorkflow)).toEqual(["workflow_dispatch"]);
    expect(preflightGuardIndex).toBe(1);
    expect(publishGuardIndex).toBe(1);
    expectNothingRunsPastGuard(preflight, preflightGuardIndex);
    expectNothingRunsPastGuard(publish, publishGuardIndex);
  });

  test("produktionshemligheterna nås först efter publik beredskap och grön CI för main", () => {
    expect(environmentOf(preflight)).toBe("production");
    expect(needsOf(preflight)).toEqual(["main_ci"]);
    expect(needsOf(preflightWorkflow.jobs.main_ci)).toEqual(["public_readiness"]);
    expect(preflightWorkflow.jobs.public_readiness.uses).toBe(
      "./.github/workflows/public-readiness.yml",
    );
  });

  test("preflightgrinden stoppar utanför main och för en commit som inte längre är main", () => {
    const guard = (preflight.steps ?? [])[preflightGuardIndex];
    expect(runGuard(guard, main).exitCode).toBe(0);
    expect(runGuard(guard, { ...main, GITHUB_REF: "refs/heads/claude/exempel" }).exitCode).not.toBe(
      0,
    );
    expect(runGuard(guard, { ...main, STUB_GIT_SHA: OTHER_SHA }).exitCode).not.toBe(0);
  });

  test("publiceringen kräver PUBLISH_PROD, main och nycklar", () => {
    const guard = (publish.steps ?? [])[publishGuardIndex];
    const env = { ...main, CLOUDFLARE_ACCOUNT_ID: "konto", CLOUDFLARE_API_TOKEN: "nyckel" };
    const approved = { "inputs.confirmation": "PUBLISH_PROD" };
    expect(runGuard(guard, env, approved).exitCode).toBe(0);
    expect(runGuard(guard, env, { "inputs.confirmation": "publish_prod" }).exitCode).not.toBe(0);
    expect(
      runGuard(guard, { ...env, GITHUB_REF: "refs/heads/claude/exempel" }, approved).exitCode,
    ).not.toBe(0);
    expect(runGuard(guard, { ...env, STUB_GIT_SHA: OTHER_SHA }, approved).exitCode).not.toBe(0);
    expect(runGuard(guard, { ...env, CLOUDFLARE_API_TOKEN: "" }, approved).exitCode).not.toBe(0);
  });
});
