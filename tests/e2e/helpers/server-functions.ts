import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

// Mockade serverfunktioner känns igen på id:t i /_serverFn/<id>. Utvecklingsservern
// kodar filen och exportnamnet som base64url-JSON. Produktionsbygget använder i
// stället sha256 av "<relativ fil>--<export>_createServerFn_handler", vilket är
// TanStack Starts standard. Båda lägena ger här exportnamnet, t.ex. "checkPlaceWebsite".
const HANDLER_SUFFIX = "_createServerFn_handler";

function functionModules(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return functionModules(path);
    return entry.name.endsWith(".functions.ts") ? [path] : [];
  });
}

let buildIds: Map<string, string> | undefined;

function buildIdToName() {
  if (buildIds) return buildIds;
  buildIds = new Map();
  for (const path of functionModules(join(process.cwd(), "src"))) {
    const file = relative(process.cwd(), path).split("\\").join("/");
    for (const [, name] of readFileSync(path, "utf8").matchAll(
      /export const (\w+) = createServerFn\b/g,
    )) {
      const id = createHash("sha256").update(`${file}--${name}${HANDLER_SUFFIX}`).digest("hex");
      buildIds.set(id, name);
    }
  }
  return buildIds;
}

export function serverFunctionName(url: string): string {
  const id = new URL(url).pathname.split("/").at(-1) ?? "";
  if (/^[0-9a-f]{64}(_\d+)?$/.test(id)) {
    const name = buildIdToName().get(id.replace(/_\d+$/, ""));
    if (!name) {
      throw new Error(
        `Okänd serverfunktion ${id}. Har TanStack Start ändrat hur id:n räknas fram?`,
      );
    }
    return name;
  }
  const decoded = JSON.parse(Buffer.from(id, "base64url").toString("utf8")) as { export: string };
  return decoded.export.replace(new RegExp(`${HANDLER_SUFFIX}$`), "");
}
