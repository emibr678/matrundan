import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  placeMergeActionSchema,
  placeMergeRequestSchema,
  placeMergeResultSchema,
  type MergeResult,
} from "./place-merge.schemas";

const input = z.union([placeMergeRequestSchema, placeMergeActionSchema]);
const sourceSchema = z.object({ providerPlaceId: z.string().min(1).max(240) }).strict();

export const handlePlaceMerge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((value) => input.parse(value))
  .handler(async ({ data, context }): Promise<MergeResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const scope = { _actor: context.userId, _group: data.groupId };
    const source = await supabaseAdmin.rpc("place_merge_source_v1", {
      ...scope,
      ...("reviewId" in data
        ? { _review: data.reviewId }
        : { _manual: data.manualPlaceId, _external: data.externalPlaceId }),
    });
    if (source.error || !source.data) return { status: "stale" };
    const existing = placeMergeResultSchema.safeParse(source.data);
    if (existing.success && existing.data.status === "already_merged") return existing.data;
    const lookup = sourceSchema.safeParse(source.data);
    if (!lookup.success) return { status: "identity_conflict" };
    const { fetchVerifiedProviderPlace } = await import("./verified-provider-place.server");
    const verified = await fetchVerifiedProviderPlace(lookup.data.providerPlaceId, true).catch(
      () => {
        throw new Error("Det gick inte att kontrollera stället mot kartan. Försök igen.");
      },
    );
    const args = { ...scope, _verified: { ...verified } };
    function read(response: { data: unknown; error: unknown }) {
      const parsed = placeMergeResultSchema.safeParse(response.data);
      if (response.error || !parsed.success)
        throw new Error("Förslaget kunde inte kontrolleras. Försök igen.");
      return parsed.data;
    }
    if (!("action" in data)) {
      return read(
        await supabaseAdmin.rpc("review_place_merge_v1", {
          ...args,
          _manual: data.manualPlaceId,
          _external: data.externalPlaceId,
        }),
      );
    }
    const review = { ...args, _review_id: data.reviewId, _version: data.version };
    const decision = read(
      await supabaseAdmin.rpc("decide_place_merge_v1", {
        ...review,
        _action: data.action,
        ...(data.action === "confirm" ? { _decisions: data.decisions } : {}),
      }),
    );
    if (data.action === "suggest" || decision.status !== "review_required") return decision;
    return read(await supabaseAdmin.rpc("complete_place_merge_v1", review));
  });
