import { rm } from "node:fs/promises";
import path from "node:path";

const FLAGS = ["--desktop", "--narrow", "--hd", "--full-page"];
const args = process.argv.slice(2).filter((argument) => argument !== "--");
const has = (flag) => args.includes(flag);
const routes = args.filter((argument) => !FLAGS.includes(argument));

if (routes.length === 0) {
  console.error(
    "Ange minst en route, exempelvis: bun run test:visual-smoke -- /matstallen?demo=1 " +
      "[--narrow] [--desktop] [--hd] [--full-page]",
  );
  process.exit(2);
}

for (const route of routes) {
  if (!route.startsWith("/")) {
    console.error(`Ogiltig route: ${route}. Routes ska börja med /.`);
    process.exit(2);
  }
}

// Phone 393 × 852 by default; 360 px and desktop on request.
const projects = [
  "phone",
  ...(has("--narrow") ? ["narrow-360"] : []),
  ...(has("--desktop") ? ["desktop-1280"] : []),
];

if (process.env.VISUAL_REVIEW_PRESERVE_EXISTING !== "1") {
  for (const project of projects) {
    await rm(path.join("visual-review", project), { recursive: true, force: true });
  }
}

console.log(`Visuell smoke check: ${routes.join(", ")} · ${projects.join(", ")}`);

const command = [
  "bunx",
  "playwright",
  "test",
  "tests/visual-review/visual-review.spec.ts",
  "--config=playwright.visual.config.ts",
  ...projects.flatMap((project) => ["--project", project]),
];

const child = Bun.spawn(command, {
  cwd: process.cwd(),
  env: {
    ...process.env,
    VISUAL_REVIEW_PATHS: routes.join(","),
    ...(has("--hd") ? { VISUAL_REVIEW_SCALE: "2" } : {}),
    ...(has("--full-page") ? { VISUAL_REVIEW_FULL_PAGE: "1" } : {}),
  },
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});

process.exit(await child.exited);
