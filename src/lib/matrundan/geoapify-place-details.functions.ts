import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isOpeningHoursSchedule, type OpeningHoursSchedule } from "./opening-hours";
import type { PlaceExternalDetails } from "./place-external-details";
import { EXTERNAL_OSM_TYPES } from "./place-location-sync";
import type { ProviderPlaceDetails } from "./place-details-provider.server";

export type { PlaceExternalDetails } from "./place-external-details";

// Den nattliga återverifieringen håller uppgifterna aktuella. Ett öppnat ställe
// behöver därför bara hämta nytt när snapshoten är äldre än en vecka.
const SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MANUAL_REFRESH_MIN_AGE_MS = 5 * 60 * 1000;

interface RpcResponse {
  data: unknown;
  error: { message?: string } | null;
}

type RpcCall = (fn: string, args?: Record<string, unknown>) => Promise<RpcResponse>;

const externalLocationSchema = z.object({
  address: z.string().min(1),
  area: z.string().nullable(),
  city: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  osmType: z.enum(EXTERNAL_OSM_TYPES).nullable(),
  osmId: z.string().nullable(),
});

const externalDetailsSchema = z.object({
  openingHours: z.custom<OpeningHoursSchedule>(isOpeningHoursSchedule).nullable(),
  website: z.string().nullable(),
  timezone: z.string().nullable(),
  location: externalLocationSchema.nullable().optional().default(null),
  fetchedAt: z.string(),
  attribution: z.string(),
  websiteVerifiedAt: z.string().nullable().optional(),
  openingHoursVerifiedAt: z.string().nullable().optional(),
  websiteMissingSince: z.string().nullable().optional(),
  openingHoursMissingSince: z.string().nullable().optional(),
  openingHoursCheckDate: z.string().nullable().optional(),
});

const contextSchema = z.object({
  providerPlaceId: z.string().min(1),
  canApplyLocation: z.boolean().optional().default(false),
  snapshot: externalDetailsSchema.nullable().optional(),
});

const applyLocationResultSchema = z.object({
  address: z.string(),
  area: z.string().nullable(),
  city: z.string(),
  lat: z.number(),
  lng: z.number(),
  sourceLinked: z.boolean(),
});

export type ApplyPlaceExternalLocationResult = z.infer<typeof applyLocationResultSchema>;

function missingRpc(message?: string, functionName?: string): boolean {
  const text = message ?? "";
  return (
    /could not find the function|schema cache/i.test(text) &&
    (!functionName ||
      text.toLocaleLowerCase("en-US").includes(functionName.toLocaleLowerCase("en-US")))
  );
}

function externalInfoContextError(message?: string): Error {
  if (/could not find the function|schema cache/i.test(message ?? "")) {
    return new Error("Kartdata är tillfälligt otillgänglig. Försök igen senare.");
  }
  return new Error("Matstället kunde inte verifieras för gruppen.");
}

function ageMs(value: string): number {
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? Date.now() - parsed : Number.POSITIVE_INFINITY;
}

async function verifiedContext(
  rpc: RpcCall,
  groupId: string,
  placeId: string,
): Promise<{
  context: z.infer<typeof contextSchema>;
  supportsSnapshots: boolean;
  supportsLocationSync: boolean;
  supportsFieldMerge: boolean;
}> {
  const newest = await rpc("get_place_external_info_context_v4", {
    _group_id: groupId,
    _place_id: placeId,
  });
  if (!newest.error) {
    return {
      context: contextSchema.parse(newest.data),
      supportsSnapshots: true,
      supportsLocationSync: true,
      supportsFieldMerge: true,
    };
  }
  if (!missingRpc(newest.error.message, "get_place_external_info_context_v4")) {
    throw externalInfoContextError(newest.error.message);
  }

  const latest = await rpc("get_place_external_info_context_v3", {
    _group_id: groupId,
    _place_id: placeId,
  });
  if (!latest.error) {
    return {
      context: contextSchema.parse(latest.data),
      supportsSnapshots: true,
      supportsLocationSync: true,
      supportsFieldMerge: false,
    };
  }
  if (!missingRpc(latest.error.message, "get_place_external_info_context_v3")) {
    throw externalInfoContextError(latest.error.message);
  }

  const current = await rpc("get_place_external_info_context_v2", {
    _group_id: groupId,
    _place_id: placeId,
  });
  if (!current.error) {
    return {
      context: contextSchema.parse(current.data),
      supportsSnapshots: true,
      supportsLocationSync: false,
      supportsFieldMerge: false,
    };
  }
  if (!missingRpc(current.error.message, "get_place_external_info_context_v2")) {
    throw externalInfoContextError(current.error.message);
  }

  const previous = await rpc("get_place_external_info_context_v1", {
    _group_id: groupId,
    _place_id: placeId,
  });
  if (previous.error) throw externalInfoContextError(previous.error.message);
  return {
    context: contextSchema.parse(previous.data),
    supportsSnapshots: false,
    supportsLocationSync: false,
    supportsFieldMerge: false,
  };
}

/**
 * Sparar leverantörens uppgifter fält för fält. Med den senaste databasen
 * raderar ett saknat värde aldrig ett tidigare, och tider som inte gick att
 * tolka räknas som okända. Returnerar true om den fältvisa vägen användes.
 */
async function saveVerifiedSnapshot(
  groupId: string,
  placeId: string,
  providerPlaceId: string,
  provider: ProviderPlaceDetails,
  supportsFieldMerge: boolean,
): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as RpcCall;
  const details = provider.details;
  const location = details.location;
  const common = {
    _group_id: groupId,
    _place_id: placeId,
    _provider_place_id: providerPlaceId,
    _website: details.website,
    _opening_hours: details.openingHours,
    _timezone: details.timezone,
    _address: location?.address ?? null,
    _area: location?.area ?? null,
    _city: location?.city ?? null,
    _lat: location?.lat ?? null,
    _lng: location?.lng ?? null,
    _osm_type: location?.osmType ?? null,
    _osm_id: location?.osmId ?? null,
    _fetched_at: details.fetchedAt,
  };

  if (supportsFieldMerge) {
    const merged = await rpc("save_place_external_info_snapshot_v3", {
      ...common,
      _website_absent: provider.websiteAbsent,
      _opening_hours_absent: provider.openingHoursAbsent,
      _opening_hours_check_date: provider.openingHoursCheckDate,
      _cuisines: provider.cuisines,
    });
    if (!merged.error) return true;
    if (!missingRpc(merged.error.message, "save_place_external_info_snapshot_v3")) {
      console.warn("[Matrundan] kunde inte spara platsdatasnapshot:", merged.error.message);
      return false;
    }
  }

  const saved = await rpc("save_place_external_info_snapshot_v2", common);
  if (!saved.error) return false;
  if (!missingRpc(saved.error.message, "save_place_external_info_snapshot_v2")) {
    console.warn("[Matrundan] kunde inte spara platsdatasnapshot:", saved.error.message);
    return false;
  }

  const legacy = await rpc("save_place_external_info_snapshot_v1", {
    _group_id: groupId,
    _place_id: placeId,
    _provider_place_id: providerPlaceId,
    _website: details.website,
    _opening_hours: details.openingHours,
    _timezone: details.timezone,
    _fetched_at: details.fetchedAt,
  });
  if (legacy.error && !missingRpc(legacy.error.message, "save_place_external_info_snapshot_v1")) {
    console.warn("[Matrundan] kunde inte spara äldre platsdatasnapshot:", legacy.error.message);
  }
  return false;
}

export const geoapifyPlaceDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        groupId: z.string().uuid(),
        placeId: z.string().uuid(),
        forceRefresh: z.boolean().optional().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<PlaceExternalDetails> => {
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as RpcCall;
    const verified = await verifiedContext(rpc, data.groupId, data.placeId);
    const snapshot = verified.context.snapshot ?? null;
    if (snapshot) {
      const snapshotAge = ageMs(snapshot.fetchedAt);
      if (!data.forceRefresh && snapshotAge <= SNAPSHOT_MAX_AGE_MS) return snapshot;
      if (data.forceRefresh && snapshotAge <= MANUAL_REFRESH_MIN_AGE_MS) return snapshot;
    }

    const { fetchPlaceDetailsOrThrow } = await import("./place-details-provider.server");
    const provider = await fetchPlaceDetailsOrThrow(verified.context.providerPlaceId);
    if (!verified.supportsSnapshots) return provider.details;
    const merged = await saveVerifiedSnapshot(
      data.groupId,
      data.placeId,
      verified.context.providerPlaceId,
      provider,
      verified.supportsFieldMerge,
    );
    // Gick sammanslagningen inte att spara visas det senast sparade läget.
    // Ett obearbetat leverantörssvar får inte få ett tappat värde att se
    // borttaget ut eller ett sämre schema att ersätta ett bättre.
    if (!merged)
      return verified.supportsFieldMerge ? (snapshot ?? provider.details) : provider.details;
    // Visa det sammanslagna läget: ett värde som källan tappat finns kvar med
    // sitt datum i stället för att försvinna ur gruppens vy.
    const reread = await rpc("get_place_external_info_context_v4", {
      _group_id: data.groupId,
      _place_id: data.placeId,
    });
    const parsed = reread.error ? null : contextSchema.safeParse(reread.data);
    if (parsed?.success && parsed.data.snapshot) return parsed.data.snapshot;
    return snapshot ?? provider.details;
  });

export const applyGeoapifyPlaceLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        groupId: z.string().uuid(),
        placeId: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<ApplyPlaceExternalLocationResult> => {
    const userRpc = context.supabase.rpc.bind(context.supabase) as unknown as RpcCall;
    const verified = await verifiedContext(userRpc, data.groupId, data.placeId);
    if (!verified.supportsLocationSync) {
      throw new Error("Omsynk av adress kräver den senaste databasversionen.");
    }
    if (!verified.context.canApplyLocation) {
      throw new Error("Endast gruppens ägare och administratörer kan använda ny kartdata.");
    }

    const { fetchPlaceDetailsOrThrow } = await import("./place-details-provider.server");
    const provider = await fetchPlaceDetailsOrThrow(verified.context.providerPlaceId);
    const details = provider.details;
    if (!details.location) {
      throw new Error("Kartdatan innehåller ingen säker adress och position att använda.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adminRpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as RpcCall;
    const location = details.location;
    const applied = await adminRpc("apply_place_external_location_v1", {
      _actor_id: context.userId,
      _group_id: data.groupId,
      _place_id: data.placeId,
      _provider_place_id: verified.context.providerPlaceId,
      _address: location.address,
      _area: location.area,
      _city: location.city,
      _lat: location.lat,
      _lng: location.lng,
      _osm_type: location.osmType,
      _osm_id: location.osmId,
      _fetched_at: details.fetchedAt,
    });
    if (applied.error) {
      if (missingRpc(applied.error.message, "apply_place_external_location_v1")) {
        throw new Error("Omsynk av adress kräver den senaste databasversionen.");
      }
      throw new Error(applied.error.message ?? "Kartdatan kunde inte användas.");
    }

    await saveVerifiedSnapshot(
      data.groupId,
      data.placeId,
      verified.context.providerPlaceId,
      provider,
      verified.supportsFieldMerge,
    );
    return applyLocationResultSchema.parse(applied.data);
  });
