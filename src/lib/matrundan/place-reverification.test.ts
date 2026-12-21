import { describe, expect, test } from "bun:test";

import { OidcRejectedError, verifyGithubOidcToken } from "./github-oidc.server";
import {
  handlePlaceReverificationRequest,
  placeReverificationPolicy,
  placeReverificationRequestSchema,
  type ReverificationDeps,
} from "./place-reverification.server";

const NOW = 1_800_000_000;

function base64Url(bytes: Uint8Array | string): string {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const keyPair = (await crypto.subtle.generateKey(
  {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  },
  true,
  ["sign", "verify"],
)) as CryptoKeyPair;
const publicJwk = (await crypto.subtle.exportKey("jwk", keyPair.publicKey)) as JsonWebKey;
const jwks = async () => [{ ...publicJwk, kid: "k1", kty: "RSA" } as never];

async function token(claims: Record<string, unknown>, kid = "k1"): Promise<string> {
  const header = base64Url(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const body = base64Url(JSON.stringify(claims));
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      keyPair.privateKey,
      new TextEncoder().encode(`${header}.${body}`),
    ),
  );
  return `${header}.${body}.${base64Url(signature)}`;
}

const prodPolicy = placeReverificationPolicy("prod")!;
const stagingPolicy = placeReverificationPolicy("staging")!;

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: "https://token.actions.githubusercontent.com",
    aud: "matrundan-place-reverification-production",
    sub: "repo:emibr678/matrundan:environment:production",
    repository: "emibr678/matrundan",
    ref: "refs/heads/main",
    environment: "production",
    job_workflow_ref:
      "emibr678/matrundan/.github/workflows/place-reverification.yml@refs/heads/main",
    iat: NOW - 10,
    exp: NOW + 300,
    ...overrides,
  };
}

async function reason(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "accepted";
  } catch (error) {
    return error instanceof OidcRejectedError ? error.message : "other";
  }
}

describe("GitHub OIDC för återverifieringen", () => {
  test("godtar bara rätt repo, miljö, ref och workflow", async () => {
    const options = { jwks, nowSeconds: NOW };
    expect(await reason(verifyGithubOidcToken(await token(claims()), prodPolicy, options))).toBe(
      "accepted",
    );
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ repository: "someone/else" }, "repository"],
      [{ environment: "staging" }, "environment"],
      [{ ref: "refs/heads/feature" }, "ref"],
      [{ aud: "matrundan-place-reverification-staging" }, "audience"],
      [{ iss: "https://evil.example" }, "issuer"],
      [{ exp: NOW - 120 }, "expired"],
      [
        {
          job_workflow_ref: "emibr678/matrundan/.github/workflows/other.yml@refs/heads/main",
        },
        "workflow",
      ],
      [{ iat: NOW - 10, exp: NOW + 7200 }, "lifetime"],
    ];
    for (const [override, expected] of cases) {
      expect(
        await reason(verifyGithubOidcToken(await token(claims(override)), prodPolicy, options)),
      ).toBe(expected);
    }
  });

  test("avvisar fel signatur och okänd nyckel", async () => {
    const options = { jwks, nowSeconds: NOW };
    const valid = await token(claims());
    const [header, body] = valid.split(".");
    const tampered = `${header}.${base64Url(JSON.stringify(claims({ ref: "refs/heads/x" })))}.${valid.split(".")[2]}`;
    expect(await reason(verifyGithubOidcToken(tampered, prodPolicy, options))).toBe("signature");
    expect(await reason(verifyGithubOidcToken(`${header}.${body}`, prodPolicy, options))).toBe(
      "malformed",
    );
    expect(
      await reason(verifyGithubOidcToken(await token(claims(), "k2"), prodPolicy, options)),
    ).toBe("unknown_key");
  });

  test("staging godtar en PR-branch men bara med stagingmiljön", async () => {
    const options = { jwks, nowSeconds: NOW };
    const branch = claims({
      aud: "matrundan-place-reverification-staging",
      environment: "staging",
      ref: "refs/pull/600/merge",
      job_workflow_ref:
        "emibr678/matrundan/.github/workflows/place-reverification.yml@refs/pull/600/merge",
    });
    expect(await reason(verifyGithubOidcToken(await token(branch), stagingPolicy, options))).toBe(
      "accepted",
    );
    expect(await reason(verifyGithubOidcToken(await token(branch), prodPolicy, options))).toBe(
      "audience",
    );
  });

  test("lokal och okänd miljö har ingen hook", () => {
    expect(placeReverificationPolicy("local")).toBeNull();
    expect(placeReverificationPolicy("unknown")).toBeNull();
  });
});

function fakeDeps(claimed: unknown[], fetchResult: (id: string) => Promise<unknown>) {
  const calls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
  const deps: ReverificationDeps = {
    rpc: async (fn, args) => {
      calls.push({ fn, args });
      if (fn === "claim_place_reverification_batch_v1") return { data: claimed, error: null };
      if (fn === "complete_place_reverification_v1") return { data: { status: "ok" }, error: null };
      if (fn === "plan_place_reverification_v1") {
        return { data: { items: [], remainingToday: 120 }, error: null };
      }
      return { data: null, error: null };
    },
    fetchDetails: fetchResult as ReverificationDeps["fetchDetails"],
  };
  return { deps, calls };
}

describe("återverifieringens omgångar", () => {
  const placeId = "20000000-0000-4000-8000-000000000001";
  const runId = "30000000-0000-4000-8000-000000000001";

  test("torrkörning läser bara planen och anropar aldrig leverantören", async () => {
    let fetched = 0;
    const { deps, calls } = fakeDeps([], async () => {
      fetched += 1;
      return { status: "not_found" };
    });
    await handlePlaceReverificationRequest({ action: "plan", limit: 20 }, deps);
    expect(fetched).toBe(0);
    expect(calls.map((call) => call.fn)).toEqual(["plan_place_reverification_v1"]);
  });

  test("ett leverantörsfel ändrar inga fält, bara utfallet failed", async () => {
    const { deps, calls } = fakeDeps(
      [{ placeId, providerPlaceId: "geo-1", reason: "due" }],
      async () => {
        throw new Error("429");
      },
    );
    const result = await handlePlaceReverificationRequest({ action: "batch", runId }, deps);
    const complete = calls.find((call) => call.fn === "complete_place_reverification_v1");
    expect(complete?.args).toEqual({
      _run_id: runId,
      _place_id: placeId,
      _provider_place_id: "geo-1",
      _outcome: "failed",
    });
    expect(result).toMatchObject({
      claimed: 1,
      done: true,
      outcomes: { failed: 1 },
      failures: { other: 1 },
    });
  });

  test("felkategorin räknas utan platsdata", async () => {
    const { deps } = fakeDeps([{ placeId, providerPlaceId: "geo-1", reason: "due" }], async () => {
      throw Object.assign(new Error("Kartdatan gällde inte det här stället."), {
        code: "identity_mismatch",
      });
    });
    const result = await handlePlaceReverificationRequest({ action: "batch", runId }, deps);
    expect(result).toMatchObject({ failures: { identity_mismatch: 1 }, idVariants: 0 });
    expect(JSON.stringify(result)).not.toContain("geo-1");
  });

  test("skickar fältvisa saknat-flaggor och kök vidare", async () => {
    const { deps, calls } = fakeDeps(
      [{ placeId, providerPlaceId: "geo-1", reason: "index_changed" }],
      async () => ({
        status: "ok",
        details: {
          website: null,
          openingHours: null,
          timezone: "Europe/Stockholm",
          fetchedAt: "2026-12-20T02:41:00.000Z",
        },
        websiteAbsent: true,
        openingHoursAbsent: false,
        openingHoursCheckDate: null,
        cuisines: ["Italienskt"],
      }),
    );
    await handlePlaceReverificationRequest({ action: "batch", runId }, deps);
    const complete = calls.find((call) => call.fn === "complete_place_reverification_v1");
    expect(complete?.args).toMatchObject({
      _outcome: "ok",
      _website_absent: true,
      _opening_hours_absent: false,
      _cuisines: ["Italienskt"],
    });
  });

  test("klienten kan inte välja ställen eller överskrida taket", () => {
    expect(
      placeReverificationRequestSchema.safeParse({
        action: "start",
        trigger: "manual",
        budget: 500,
      }).success,
    ).toBe(false);
    expect(
      placeReverificationRequestSchema.safeParse({ action: "batch", runId, placeIds: [placeId] }),
    ).toMatchObject({ success: true, data: { action: "batch", runId } });
    expect(placeReverificationRequestSchema.safeParse({ action: "delete" }).success).toBe(false);
  });
});
