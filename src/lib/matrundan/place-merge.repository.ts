import { supabase } from "@/integrations/supabase/client";
import { placeMergeOptionsSchema, type MergeOption } from "./place-merge.schemas";

export async function listPlaceMergeOptions(
  groupId: string,
  placeIds: string[],
): Promise<MergeOption[]> {
  const { data, error } = await supabase.rpc("place_merge_options_v1", {
    _group: groupId,
    _places: placeIds,
  });
  const result = placeMergeOptionsSchema.safeParse(data);
  return !error && result.success ? result.data : [];
}

export async function resolveGroupPlace(groupId: string, placeId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("resolve_group_place_v1", {
    _group: groupId,
    _place: placeId,
  });
  return error ? null : data;
}
