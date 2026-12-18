/** Authenticated OSM selection. No separate canonical write path. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { APP_ENVIRONMENT, OSM_PRODUCTION_ENABLED } from "@/lib/app-environment";
import { getRequest } from "@tanstack/react-start/server";
import { isOsmEnvironmentEnabled, osmRequestEnvironment } from "./osm-runtime-policy";
import { osmSearchCriteria } from "./osm-search-catalogue";
import { osmCatalogueFilterSchema, osmCatalogueResponseSchema } from "./osm-search-v2";
import { providerIdentityReviewSchema } from "./place-discovery.schemas";
import type { PlaceSuggestion } from "./places-provider";

/**
 * H2a: an OSM-only search row becomes addable only after the authenticated
 * server has resolved the exact OSM object to a verified Geoapify Places ID.
 * There is intentionally NO OSM-specific write/RPC in this staging pilot.
 */
export const resolveOsmStagingSelection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        groupId: z.string().uuid(),
        osmType: z.enum(["node", "way", "relation"]),
        osmId: z.string().regex(/^[1-9][0-9]{0,18}$/),
        lat: z.number().finite().min(-90).max(90),
        lng: z.number().finite().min(-180).max(180),
        filterId: z.union([osmCatalogueFilterSchema, z.literal("map:all")]),
        phase: z.enum(["direct", "related"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<PlaceSuggestion> => {
    if (
      !isOsmEnvironmentEnabled(
        osmRequestEnvironment({
          environment: APP_ENVIRONMENT,
          requestUrl: getRequest()?.url,
          issuer: context.claims.iss,
        }),
        OSM_PRODUCTION_ENABLED,
      )
    ) {
      throw new Error("Den kompletterande sökkällan är inte tillgänglig.");
    }
    const access = await context.supabase.rpc("get_place_discovery_context_v1", {
      _group_id: data.groupId,
    });
    if (access.error) throw new Error("Gruppen kunde inte verifieras.");

    const source = { osmType: data.osmType, osmId: data.osmId };
    // Re-check the selected OSM ID against the server-owned staging snapshot.
    // The supplied position is only an approximate locator, not identity proof.
    // A mismatched, old, out-of-scope or no-longer-indexed row fails closed.
    const direct = osmSearchCriteria(data.filterId, "direct");
    const related = osmSearchCriteria(data.filterId, "related");
    if (!osmSearchCriteria(data.filterId, data.phase).length)
      throw new Error("OSM-sökvalet kunde inte verifieras.");
    const { resolveOsmGeoapifyIdentity, verifyOsmIndexSelection } =
      await import("./osm-geoapify-bridge.server");
    let provider: Awaited<ReturnType<typeof resolveOsmGeoapifyIdentity>>;
    try {
      const location = await verifyOsmIndexSelection(
        source,
        { lat: data.lat, lng: data.lng },
        async (cursor) => {
          const response = await context.supabase.rpc("osm_staging_search_v2", {
            _areas: [{ id: "selection", mode: "point", lat: data.lat, lng: data.lng }],
            _radius_km: 0.05,
            _direct: JSON.parse(JSON.stringify(direct)),
            _related: JSON.parse(JSON.stringify(related)),
            _limit: 20,
            _cursor: JSON.parse(JSON.stringify(cursor ?? null)),
          });
          if (response.error) throw new Error("OSM_PLACE_UNVERIFIED");
          const page = osmCatalogueResponseSchema.parse(response.data);
          return {
            ...page,
            results: page.results.flatMap((row) =>
              row.distanceM !== null && row.matchPhase === data.phase
                ? [{ ...row, distanceM: row.distanceM }]
                : [],
            ),
          };
        },
      );
      provider = await resolveOsmGeoapifyIdentity(source, location);
    } catch {
      // No automatic fallback to client-supplied coordinates or a fake
      // Geoapify source. A manual addition remains a separate explicit action.
      throw new Error(
        "Kartträffen kunde inte verifieras. Prova att söka efter namnet eller lägg till manuellt.",
      );
    }

    const response = await context.supabase.rpc("match_place_discovery_candidates_v1", {
      _group_id: data.groupId,
      _items: [
        {
          externalId: provider.externalId,
          name: provider.name,
          category: provider.category,
          cuisines: provider.cuisines,
          address: provider.address,
          area: provider.area,
          city: provider.city,
          lat: provider.lat,
          lng: provider.lng,
          osmType: data.osmType,
          osmId: data.osmId,
        },
      ],
    });
    if (response.error) throw new Error("Matstället kunde inte kontrolleras mot gruppen.");
    const review = z
      .array(providerIdentityReviewSchema)
      .parse(response.data)
      .find((item) => item.providerPlaceId === provider.externalId);
    if (!review) throw new Error("Matställets identitet kunde inte verifieras.");
    return {
      kind: "provider",
      provider: "geoapify",
      externalId: provider.externalId,
      resultKey: "provider:geoapify:" + provider.externalId,
      searchIdentityKey: "osm:" + data.osmType + ":" + data.osmId,
      name: provider.name,
      category: provider.category,
      cuisines: provider.cuisines,
      address: provider.address,
      area: provider.area ?? undefined,
      city: provider.city,
      lat: provider.lat,
      lng: provider.lng,
      // Only public identity metadata is sent back to the client. This is
      // revalidated by the existing write server via expectedSource.
      raw: JSON.stringify(source),
      identity: review,
    };
  });
