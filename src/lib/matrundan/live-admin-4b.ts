import { z } from "zod";
import { normalizeOccasionClassification } from "./occasions";
import type { Occasion, PlaceCategory, VisibleReview } from "./types";
import { rpcClient } from "./rpc-client";

export async function archiveGroup(groupId: string): Promise<void> {
  await rpcClient.callVoid("archive_group", { _group_id: groupId });
}

export async function reactivateGroup(groupId: string): Promise<void> {
  await rpcClient.callVoid("reactivate_group", { _group_id: groupId });
}

export async function archiveGroupPlace(groupId: string, placeId: string): Promise<void> {
  await rpcClient.callVoid("archive_group_place", {
    _group_id: groupId,
    _place_id: placeId,
  });
}

export async function restoreGroupPlace(groupId: string, placeId: string): Promise<void> {
  await rpcClient.callVoid("restore_group_place", {
    _group_id: groupId,
    _place_id: placeId,
  });
}

/** Stängt för gott eller Öppet igen. Gäller direkt i gruppen; andra får en fråga. */
export async function setGroupPlaceClosed(
  groupId: string,
  placeId: string,
  closed: boolean,
): Promise<void> {
  await rpcClient.callVoid("set_group_place_closed_v1", {
    _group_id: groupId,
    _place_id: placeId,
    _closed: closed,
  });
}

export interface GroupPlaceMetadataInput {
  categoryOverride: PlaceCategory | null;
  cuisinesOverride: string[] | null;
  symbolOverride?: string | null;
  occasions: Occasion[];
  notes: string | null;
}

export async function updateGroupPlaceMetadata(
  groupId: string,
  placeId: string,
  input: GroupPlaceMetadataInput,
): Promise<void> {
  try {
    await rpcClient.callVoid("update_group_place_metadata_v2", {
      _group_id: groupId,
      _place_id: placeId,
      _category_override: input.categoryOverride,
      _cuisines_override: input.cuisinesOverride,
      _symbol_override: input.symbolOverride ?? null,
      _occasions: input.occasions,
      _notes: input.notes,
    });
  } catch (error) {
    const missingRpc =
      error instanceof Error && /could not find the function|schema cache/i.test(error.message);
    if (missingRpc && input.symbolOverride == null) {
      await rpcClient.callVoid("update_group_place_metadata", {
        _group_id: groupId,
        _place_id: placeId,
        _category_override: input.categoryOverride,
        _cuisines_override: input.cuisinesOverride,
        _occasions: input.occasions,
        _notes: input.notes,
      });
      return;
    }
    if (missingRpc) {
      throw new Error("Symbolvalet är inte aktiverat i den här miljön ännu.");
    }
    throw error;
  }
}

/**
 * Sparar Typ av upplevelse bara om gruppen saknar den och returnerar den typ som
 * faktiskt gäller. Rör ingen annan metadata (Issue #577).
 */
export async function setGroupPlaceOccasionsIfMissing(
  groupId: string,
  placeId: string,
  occasions: Occasion[],
): Promise<Occasion[]> {
  const effective = await rpcClient.call(
    "set_group_place_occasions_if_missing_v1",
    { _group_id: groupId, _place_id: placeId, _occasions: occasions },
    z.array(z.string()),
  );
  return normalizeOccasionClassification(effective);
}

export type ReviewEditInput = Pick<
  VisibleReview,
  "overall" | "taste" | "value" | "service" | "atmosphere" | "comment"
>;

export async function updateOwnReview(
  groupId: string,
  reviewId: string,
  input: ReviewEditInput,
): Promise<void> {
  await rpcClient.callVoid("update_own_review_v3", {
    _group_id: groupId,
    _review_id: reviewId,
    _overall: input.overall,
    _taste: input.taste ?? null,
    _value: input.value ?? null,
    _service: input.service ?? null,
    _atmosphere: input.atmosphere ?? null,
    _comment: input.comment ?? null,
  });
}

export interface ReviewModelUpgradeInput {
  taste: number;
  value: number;
  service: number;
  atmosphere: number;
  comment: string | null;
}

export async function upgradeOwnReviewModel(
  groupId: string,
  reviewId: string,
  input: ReviewModelUpgradeInput,
): Promise<void> {
  await rpcClient.callVoid("upgrade_own_review_model_v1", {
    _group_id: groupId,
    _review_id: reviewId,
    _taste: input.taste,
    _value: input.value,
    _service: input.service,
    _atmosphere: input.atmosphere,
    _comment: input.comment,
  });
}
