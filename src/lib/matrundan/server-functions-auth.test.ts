import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { requestHandler } from "@tanstack/react-start/server";
import { runWithStartContext } from "@tanstack/start-storage-context";

// Katalogtest för servergränsen: varje serverfunktion avvisar ett anrop utan
// giltig inloggning innan den hinner göra något, och inget går ut på nätet.
// Undantagen är uttryckliga och motiverade, som get_invitation_preview i
// databasens katalogtest.

const PUBLIC_SERVER_FUNCTIONS: Record<string, string> = {
  // Den publika VAPID-nyckeln behövs för att webbläsaren ska kunna starta en
  // pushprenumeration och är ingen hemlighet.
  "notifications.functions.ts:getPushPublicKey": "publik pushnyckel",
};

type ServerFunction = {
  method?: string;
  __executeServer: (options: unknown) => Promise<{ result?: unknown; error?: unknown }>;
};

function isServerFunction(value: unknown): value is ServerFunction {
  return typeof (value as ServerFunction | null)?.__executeServer === "function";
}

const outboundRequests: string[] = [];
const originalFetch = globalThis.fetch;
const originalEnv = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
};

beforeAll(() => {
  process.env.SUPABASE_URL = "https://exempel.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_exempel";
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
    outboundRequests.push(String(input));
    throw new Error("Inga nätverksanrop i testet");
  }) as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function callWithoutSession(fn: ServerFunction, authorization?: string) {
  const headers = new Headers();
  if (authorization) headers.set("authorization", authorization);
  const request = new Request("https://staging.matrundan.workers.dev/_serverFn/test", {
    method: "POST",
    headers,
  });
  let outcome: { result?: unknown; error?: unknown } = {};
  await requestHandler(async () => {
    outcome = await runWithStartContext(
      { request, contextAfterGlobalMiddlewares: {}, startOptions: {} } as never,
      () => fn.__executeServer({ method: fn.method ?? "POST", data: {}, context: {} }),
    );
    return new Response(null, { status: 204 });
  })(request, undefined as never);
  return outcome;
}

const modules = [...new Bun.Glob("src/**/*.functions.ts").scanSync({ cwd: process.cwd() })]
  .filter((path) => !path.endsWith(".test.ts"))
  .sort();

const serverFunctions = (
  await Promise.all(
    modules.map(async (path) => {
      const module = (await import(`${process.cwd()}/${path}`)) as Record<string, unknown>;
      const file = path.split("/").at(-1) as string;
      return Object.entries(module)
        .filter(([, value]) => isServerFunction(value))
        .map(([name, value]) => ({ id: `${file}:${name}`, fn: value as ServerFunction }));
    }),
  )
).flat();

describe("serverfunktionernas inloggningskrav", () => {
  test("katalogen hittar appens serverfunktioner", () => {
    expect(serverFunctions.length).toBeGreaterThan(20);
    for (const id of Object.keys(PUBLIC_SERVER_FUNCTIONS)) {
      expect(serverFunctions.map((entry) => entry.id)).toContain(id);
    }
  });

  for (const { id, fn } of serverFunctions) {
    if (id in PUBLIC_SERVER_FUNCTIONS) continue;

    test(`${id} avvisar anrop utan eller med ogiltig inloggning`, async () => {
      const before = outboundRequests.length;
      for (const [authorization, message] of [
        [undefined, "Unauthorized: No authorization header provided"],
        ["Bearer inte-en-jwt", "Unauthorized: Invalid token"],
      ] as const) {
        const outcome = await callWithoutSession(fn, authorization);
        expect(outcome.result).toBeUndefined();
        expect((outcome.error as Error | undefined)?.message).toBe(message);
      }
      expect(outboundRequests.slice(before)).toEqual([]);
    });
  }
});
