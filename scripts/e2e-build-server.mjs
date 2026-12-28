// Bygger appen som Cloudflare-artefakt och serverar den i workerd för e2e.
// Playwright startar skriptet när MATRUNDAN_E2E_SERVER=build. Samma bygge som
// staging och produktion, med två skillnader: Supabase pekar på e2e-värdena och
// diagnostiksidan för kartan finns kvar (VITE_MATRUNDAN_E2E_HARNESS).
import { spawn } from "node:child_process";

const WRANGLER_VERSION = process.env.WRANGLER_VERSION ?? "4.125.0";
const port = process.env.MATRUNDAN_E2E_PORT ?? "4173";
const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "http://127.0.0.1:54321";
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_matrundan_e2e";

function run(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", env });
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => child.kill(signal));
    child.on("exit", (code, signal) =>
      code === 0 ? resolve() : reject(new Error(`${command} avslutades med ${code ?? signal}`)),
    );
  });
}

await run("bun", ["run", "cloudflare:build"], {
  ...process.env,
  VITE_SUPABASE_URL: supabaseUrl,
  VITE_SUPABASE_PUBLISHABLE_KEY: supabaseKey,
  VITE_MATRUNDAN_E2E_HARNESS: "1",
});

await run(
  "npx",
  [
    "--yes",
    `wrangler@${WRANGLER_VERSION}`,
    "dev",
    "--config",
    "wrangler.json",
    "--ip",
    "127.0.0.1",
    "--port",
    port,
    "--log-level",
    "warn",
    "--show-interactive-dev-session=false",
    "--var",
    `SUPABASE_URL:${supabaseUrl}`,
    "--var",
    `SUPABASE_PUBLISHABLE_KEY:${supabaseKey}`,
    "--var",
    `MATRUNDAN_PUBLIC_URL:http://127.0.0.1:${port}`,
  ],
  { ...process.env, WRANGLER_SEND_METRICS: "false" },
);
