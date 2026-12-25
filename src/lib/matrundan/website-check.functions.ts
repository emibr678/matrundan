import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeWebsiteUrl } from "./place-links";
import type { WebsiteCheckStatus } from "./website-check";

type RpcCall = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string } | null }>;

/**
 * Provar en webbplats innan den sparas. Databasen avgör att medlemmen får ändra
 * stället och hur ofta. Går kontrollen inte att göra är svaret `unknown`.
 */
export const checkPlaceWebsite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        groupId: z.string().uuid(),
        placeId: z.string().uuid(),
        website: z.string().min(1).max(2048),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<WebsiteCheckStatus> => {
    const website = normalizeWebsiteUrl(data.website);
    if (!website) return "broken";
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as RpcCall;
    const allowed = await rpc("begin_place_website_check_v1", {
      _group_id: data.groupId,
      _place_id: data.placeId,
    });
    if (allowed.error || allowed.data !== true) return "unknown";
    const { checkWebsiteReachable } = await import("./website-check.server");
    return checkWebsiteReachable(website);
  });
