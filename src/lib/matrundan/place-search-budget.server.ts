import { AsyncLocalStorage } from "node:async_hooks";

import type { SearchProbeTrial } from "./adaptive-search-probe";

interface ProbeTiming {
  stream: string;
  phase: string;
  ms: number;
  count?: number;
}

interface SearchBudgetState {
  requestLimit: number;
  creditLimit: number;
  deadline: number;
  requests: number;
  cacheHits: number;
  reservedCredits: number;
  limited: boolean;
  active: number;
  waiters: Array<() => void>;
  probe?: { trial: SearchProbeTrial; timings: ProbeTiming[] };
}

const currentBudget = new AsyncLocalStorage<SearchBudgetState>();

/** Conservative reservations, not a provider billing report. */
export function estimatedGeoapifyCredits(url: URL): number {
  if (url.pathname === "/v2/places") {
    return Number(url.searchParams.get("limit") ?? "20") > 20 ? 4 : 1;
  }
  if (url.pathname.includes("/boundaries/")) return 4;
  if (url.pathname.includes("/place-details")) {
    return url.searchParams.get("features")?.includes("full_geometry") ? 4 : 2;
  }
  return 1;
}

export async function withPlaceSearchBudget<T extends object>(
  limits: { requests: number; credits: number; timeoutMs?: number },
  run: () => Promise<T>,
  trial?: SearchProbeTrial,
): Promise<
  T & {
    budgetUsage: { requests: number; cacheHits: number; reservedCredits: number; limited: boolean };
    probeTimings?: ProbeTiming[];
  }
> {
  const state: SearchBudgetState = {
    cacheHits: 0,
    requestLimit: Math.max(0, Math.min(25, limits.requests)),
    creditLimit: Math.max(0, Math.min(40, limits.credits)),
    deadline: Date.now() + (limits.timeoutMs ?? 10_000),
    requests: 0,
    reservedCredits: 0,
    limited: false,
    active: 0,
    waiters: [],
    ...(trial ? { probe: { trial, timings: [] } } : {}),
  };
  const result = await currentBudget.run(state, run);
  return {
    ...result,
    ...(state.probe ? { probeTimings: state.probe.timings } : {}),
    budgetUsage: {
      requests: state.requests,
      cacheHits: state.cacheHits,
      reservedCredits: state.reservedCredits,
      limited: state.limited,
    },
  };
}

/** Reserve atomically before each cache-miss fetch. Failed/aborted calls still count. */
export async function budgetProviderRequest<T>(
  estimatedCredits: number,
  run: () => Promise<T>,
  stream = "other",
) {
  const state = currentBudget.getStore();
  if (!state) return run();
  const queued = performance.now();
  while (state.active >= 2) {
    await new Promise<void>((resolve) => state.waiters.push(resolve));
  }
  if (
    Date.now() >= state.deadline ||
    state.requests >= state.requestLimit ||
    state.reservedCredits + estimatedCredits > state.creditLimit
  ) {
    state.limited = true;
    // A denied request must also wake queued peers; otherwise they can hang forever.
    state.waiters.splice(0).forEach((wake) => wake());
    throw new Error("GEOAPIFY_SEARCH_BUDGET: Sökningens anropsbudget har nåtts.");
  }

  recordProbeTiming(stream, "queue", queued);
  state.active += 1;
  state.requests += 1;
  state.reservedCredits += estimatedCredits;
  try {
    return await run();
  } finally {
    state.active -= 1;
    state.waiters.shift()?.();
  }
}

/** Remaining whole-search deadline also bounds each individual HTTP fetch. */
export function remainingPlaceSearchTimeMs(): number {
  const state = currentBudget.getStore();
  return state ? Math.max(1, state.deadline - Date.now()) : 10_000;
}

export function currentSearchProbeTrial() {
  return currentBudget.getStore()?.probe?.trial;
}

export function recordProbeTiming(stream: string, phase: string, started: number, count?: number) {
  currentBudget.getStore()?.probe?.timings.push({
    stream,
    phase,
    ms: Math.round(performance.now() - started),
    ...(count === undefined ? {} : { count }),
  });
}

export function recordPlaceSearchCacheHit() {
  const state = currentBudget.getStore();
  if (state) state.cacheHits++;
}
