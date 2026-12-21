import { z } from "zod";

import type { AppEnvironment } from "@/lib/app-environment";
import type { GithubOidcPolicy } from "./github-oidc.server";

/**
 * Nattlig återverifiering av använda ställen (#557). GitHub Actions anropar
 * Workern i små omgångar; servern äger urval, budget, dagligt tak och leaser.
 * Ett fel för ett ställe påverkar aldrig dess fält, bara dess backoff.
 */

export const PLACE_REVERIFICATION_REPOSITORY = "emibr678/matrundan";
export const PLACE_REVERIFICATION_WORKFLOW = ".github/workflows/place-reverification.yml";
export const PLACE_REVERIFICATION_BATCH_SIZE = 10;

export function placeReverificationAudience(environment: "production" | "staging"): string {
  return `matrundan-place-reverification-${environment}`;
}

/** Varje Worker godtar bara token för sin egen miljö. */
export function placeReverificationPolicy(environment: AppEnvironment): GithubOidcPolicy | null {
  if (environment === "prod") {
    return {
      audience: placeReverificationAudience("production"),
      repository: PLACE_REVERIFICATION_REPOSITORY,
      environment: "production",
      workflowPath: PLACE_REVERIFICATION_WORKFLOW,
      allowedRefs: ["refs/heads/main"],
    };
  }
  if (environment === "staging") {
    return {
      audience: placeReverificationAudience("staging"),
      repository: PLACE_REVERIFICATION_REPOSITORY,
      environment: "staging",
      workflowPath: PLACE_REVERIFICATION_WORKFLOW,
      // Staging får provas från en PR-branch före merge.
      allowedRefs: null,
    };
  }
  return null;
}

export const placeReverificationRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("plan"), limit: z.number().int().min(1).max(200).default(60) }),
  z.object({
    action: z.literal("start"),
    trigger: z.enum(["schedule", "manual", "test"]),
    budget: z.number().int().min(1).max(200).default(60),
  }),
  z.object({ action: z.literal("batch"), runId: z.string().uuid() }),
  z.object({ action: z.literal("finish"), runId: z.string().uuid() }),
]);

export type PlaceReverificationRequest = z.infer<typeof placeReverificationRequestSchema>;

const claimedSchema = z.array(
  z.object({
    placeId: z.string().uuid(),
    providerPlaceId: z.string().min(1),
    reason: z.string(),
  }),
);

interface RpcResponse {
  data: unknown;
  error: { message?: string } | null;
}

export type RpcCall = (fn: string, args?: Record<string, unknown>) => Promise<RpcResponse>;

export interface ReverificationDeps {
  rpc: RpcCall;
  fetchDetails: (providerPlaceId: string) => Promise<
    | { status: "not_found" }
    | {
        status: "ok";
        details: {
          website: string | null;
          openingHours: unknown;
          timezone: string | null;
          fetchedAt: string;
        };
        websiteAbsent: boolean;
        openingHoursAbsent: boolean;
        openingHoursCheckDate: string | null;
        providerIdVariant?: boolean;
        cuisines: string[];
      }
  >;
}

async function call(rpc: RpcCall, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const result = await rpc(fn, args);
  if (result.error) throw new Error(result.error.message ?? `${fn} misslyckades`);
  return result.data;
}

export interface BatchSummary {
  claimed: number;
  done: boolean;
  outcomes: Record<string, number>;
  /** Felkategorier för misslyckade kontroller, utan platsdata. */
  failures: Record<string, number>;
  /** Svar för samma OSM-objekt där leverantörens id hade annan koordinatdel. */
  idVariants: number;
}

/** Felkategori från leverantörsfelet (utan att läsa platsdata eller meddelande). */
export function failureCode(error: unknown): string {
  const code = error && typeof error === "object" ? (error as { code?: unknown }).code : null;
  return typeof code === "string" && /^[a-z_]{1,40}$/.test(code) ? code : "other";
}

/** En omgång: reservera, hämta och slutför högst tio ställen. */
export async function runPlaceReverificationBatch(
  runId: string,
  deps: ReverificationDeps,
): Promise<BatchSummary> {
  const claimed = claimedSchema.parse(
    await call(deps.rpc, "claim_place_reverification_batch_v1", {
      _run_id: runId,
      _limit: PLACE_REVERIFICATION_BATCH_SIZE,
    }),
  );
  const outcomes: Record<string, number> = {};
  const failures: Record<string, number> = {};
  let idVariants = 0;
  for (const item of claimed) {
    let args: Record<string, unknown>;
    try {
      const result = await deps.fetchDetails(item.providerPlaceId);
      args =
        result.status === "not_found"
          ? { _outcome: "not_found" }
          : {
              _outcome: "ok",
              _website: result.details.website,
              _website_absent: result.websiteAbsent,
              _opening_hours: result.details.openingHours,
              _opening_hours_absent: result.openingHoursAbsent,
              _opening_hours_check_date: result.openingHoursCheckDate,
              _timezone: result.details.timezone,
              _cuisines: result.cuisines,
              _fetched_at: result.details.fetchedAt,
            };
      if (result.status === "ok" && result.providerIdVariant) idVariants += 1;
    } catch (error) {
      // Tillfälligt fel, kvotgräns eller oväntat svar: inga fält ändras.
      args = { _outcome: "failed" };
      const code = failureCode(error);
      failures[code] = (failures[code] ?? 0) + 1;
    }
    const completed = (await call(deps.rpc, "complete_place_reverification_v1", {
      _run_id: runId,
      _place_id: item.placeId,
      _provider_place_id: item.providerPlaceId,
      ...args,
    })) as { status?: string } | null;
    const key = completed?.status === "stale" ? "stale" : String(args._outcome);
    outcomes[key] = (outcomes[key] ?? 0) + 1;
  }
  return {
    claimed: claimed.length,
    done: claimed.length < PLACE_REVERIFICATION_BATCH_SIZE,
    outcomes,
    failures,
    idVariants,
  };
}

export async function handlePlaceReverificationRequest(
  request: PlaceReverificationRequest,
  deps: ReverificationDeps,
): Promise<Record<string, unknown>> {
  switch (request.action) {
    case "plan":
      // Torrkörning: bara läsning, inga leverantörsanrop och inga skrivningar.
      return {
        plan: await call(deps.rpc, "plan_place_reverification_v1", { _limit: request.limit }),
      };
    case "start":
      return {
        runId: await call(deps.rpc, "start_place_reverification_run_v1", {
          _trigger: request.trigger,
          _budget: request.budget,
        }),
      };
    case "batch":
      return { ...(await runPlaceReverificationBatch(request.runId, deps)) };
    case "finish":
      return {
        summary: await call(deps.rpc, "finish_place_reverification_run_v1", {
          _run_id: request.runId,
        }),
      };
  }
}
