import { z } from "zod";

import { isOpeningHoursSchedule, type OpeningHoursSchedule } from "./opening-hours";
import { rpcClient } from "./rpc-client";
import type { PlaceCategory } from "./types";

export const PLACE_MAINTENANCE_STATUSES = ["open", "needs_osm", "resolved", "dismissed"] as const;
export type PlaceMaintenanceStatus = (typeof PLACE_MAINTENANCE_STATUSES)[number];

export const PLACE_MAINTENANCE_KINDS = ["improvement_candidate", "reported_error"] as const;
export type PlaceMaintenanceKind = (typeof PLACE_MAINTENANCE_KINDS)[number];

export const PLACE_MAINTENANCE_TARGET_KINDS = ["canonical_place", "provider_suggestion"] as const;
export type PlaceMaintenanceTargetKind = (typeof PLACE_MAINTENANCE_TARGET_KINDS)[number];

export const PLACE_MAINTENANCE_ISSUE_CATEGORIES = [
  "unmatched_verified_manual",
  "missing_in_source",
  "source_conflict",
  "source_value_removed",
  "shared_fact_conflict",
  "source_unavailable",
  "missing_in_osm",
  "closed_or_replaced",
  "wrong_name",
  "wrong_address",
  "wrong_website",
  "wrong_opening_hours",
  "duplicate",
  "other",
] as const;
export type PlaceMaintenanceIssueCategory = (typeof PLACE_MAINTENANCE_ISSUE_CATEGORIES)[number];

export const PLACE_MAINTENANCE_DISMISSAL_REASONS = [
  "not_relevant",
  "insufficient_evidence",
  "not_food_place",
  "already_handled",
] as const;
export type PlaceMaintenanceDismissalReason = (typeof PLACE_MAINTENANCE_DISMISSAL_REASONS)[number];

const categorySchema = z.enum(["restaurang", "café", "bageri", "snabbmat", "pub", "matvagn"]);
const statusSchema = z.enum(PLACE_MAINTENANCE_STATUSES);
const kindSchema = z.enum(PLACE_MAINTENANCE_KINDS);
const targetKindSchema = z.enum(PLACE_MAINTENANCE_TARGET_KINDS);
const issueCategorySchema = z.enum(PLACE_MAINTENANCE_ISSUE_CATEGORIES);
const dismissalReasonSchema = z.enum(PLACE_MAINTENANCE_DISMISSAL_REASONS);

const sourceSchema = z.object({
  provider: z.string().min(1),
  providerPlaceId: z.string().min(1),
});

const osmNoteSchema = z.object({
  submissionState: z.string().nullable(),
  url: z.string().nullable(),
  status: z.string().nullable(),
});

export type PlaceMaintenanceField = "website" | "opening_hours";

const factValueSchema = z
  .object({
    website: z.string().nullable().optional(),
    openingHours: z.custom<OpeningHoursSchedule>(isOpeningHoursSchedule).nullable().optional(),
    enteredAt: z.string().nullable().optional(),
    verifiedAt: z.string().nullable().optional(),
    publicSourceUrl: z.string().nullable().optional(),
  })
  .passthrough();

export type PlaceMaintenanceFactValue = z.infer<typeof factValueSchema>;

const detailsSchema = z
  .object({
    matrundan: factValueSchema.optional(),
    source: factValueSchema.optional(),
    current: factValueSchema.optional(),
    proposed: factValueSchema.optional(),
  })
  .passthrough()
  .nullable()
  .default(null);

const currentFieldSchema = z
  .object({
    source: z
      .object({
        value: z.unknown(),
        verifiedAt: z.string().nullable().optional(),
        missingSince: z.string().nullable().optional(),
        checkDate: z.string().nullable().optional(),
      })
      .nullable(),
    shared: z
      .object({
        value: z.unknown(),
        enteredAt: z.string(),
        expiresAt: z.string().nullable().optional(),
        confirmed: z.boolean(),
      })
      .nullable(),
  })
  .nullable()
  .optional();

const currentFactsSchema = z
  .object({ website: currentFieldSchema, openingHours: currentFieldSchema })
  .nullable()
  .optional()
  .default(null);

const workItemSchema = z.object({
  workItemId: z.string().uuid(),
  kind: kindSchema,
  targetKind: targetKindSchema,
  placeId: z.string().uuid().nullable(),
  issueCategory: issueCategorySchema,
  status: statusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  resolvedAt: z.string().nullable(),
  dismissalReason: dismissalReasonSchema.nullable(),
  name: z.string().min(1),
  category: categorySchema.nullable(),
  address: z.string(),
  area: z.string().nullable(),
  city: z.string(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  website: z.string().nullable(),
  activeSource: sourceSchema.nullable(),
  externalReference: sourceSchema.nullable(),
  osmNote: osmNoteSchema.nullable(),
  field: z.enum(["website", "opening_hours"]).nullable().optional().default(null),
  details: detailsSchema.optional().default(null),
  reportDescription: z.string().nullable().optional().default(null),
  resolution: z.string().nullable().optional().default(null),
  currentFacts: currentFactsSchema,
});

const pageSchema = z.object({
  items: z.array(workItemSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});

export interface PlaceMaintenanceWorkItem {
  workItemId: string;
  kind: PlaceMaintenanceKind;
  targetKind: PlaceMaintenanceTargetKind;
  placeId: string | null;
  issueCategory: PlaceMaintenanceIssueCategory;
  status: PlaceMaintenanceStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  dismissalReason: PlaceMaintenanceDismissalReason | null;
  name: string;
  category: PlaceCategory | null;
  address: string;
  area: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  website: string | null;
  activeSource: { provider: string; providerPlaceId: string } | null;
  externalReference: { provider: string; providerPlaceId: string } | null;
  osmNote: { submissionState: string | null; url: string | null; status: string | null } | null;
  field: PlaceMaintenanceField | null;
  details: {
    matrundan?: PlaceMaintenanceFactValue;
    source?: PlaceMaintenanceFactValue;
    current?: PlaceMaintenanceFactValue;
    proposed?: PlaceMaintenanceFactValue;
  } | null;
  /** Rapportörens beskrivning, bara när den uttryckligen delats med platsunderhållet. */
  reportDescription: string | null;
  resolution: string | null;
  currentFacts: z.infer<typeof currentFactsSchema>;
}

export interface PlaceMaintenancePage {
  items: PlaceMaintenanceWorkItem[];
  total: number;
  limit: number;
  offset: number;
}

export async function getPlaceMaintenanceAccess(): Promise<boolean> {
  return rpcClient.call(
    "get_place_maintenance_access_v1",
    {},
    z.boolean(),
    "Kunde inte kontrollera behörighet till Platsunderhåll.",
  );
}

export async function listPlaceMaintenanceWorkItems(input?: {
  status?: PlaceMaintenanceStatus | null;
  kind?: PlaceMaintenanceKind | null;
  limit?: number;
  offset?: number;
}): Promise<PlaceMaintenancePage> {
  return rpcClient.call(
    "list_place_maintenance_work_items_v1",
    {
      _status: input?.status ?? null,
      _kind: input?.kind ?? null,
      _limit: input?.limit ?? 50,
      _offset: input?.offset ?? 0,
    },
    pageSchema,
    "Kunde inte läsa underhållskön.",
  );
}

export type PlaceMaintenanceScope = "todo" | "history";

export async function listPlaceMaintenanceWorkItemsV2(input: {
  scope: PlaceMaintenanceScope;
  limit?: number;
  offset?: number;
}): Promise<PlaceMaintenancePage> {
  return rpcClient.call(
    "list_place_maintenance_work_items_v2",
    { _scope: input.scope, _limit: input.limit ?? 100, _offset: input.offset ?? 0 },
    pageSchema,
    "Kunde inte läsa underhållskön.",
  );
}

export type PlaceFactConflictDecision = "use_matrundan" | "use_source" | "keep_current";

/**
 * Beslutet binds till den version av ärendet som visades. Har ärendet,
 * källan eller den gemensamma uppgiften ändrats avvisar servern beslutet.
 */
export async function decidePlaceFactConflict(
  workItemId: string,
  decision: PlaceFactConflictDecision,
  expectedUpdatedAt: string,
): Promise<void> {
  await rpcClient.callVoid("decide_place_fact_conflict_v2", {
    _work_item_id: workItemId,
    _decision: decision,
    _expected_updated_at: expectedUpdatedAt,
  });
}

const reverificationSummarySchema = z
  .object({
    finishedAt: z.string().nullable(),
    checked: z.number().int().nonnegative(),
    improved: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
  })
  .nullable();

export type PlaceReverificationSummary = z.infer<typeof reverificationSummarySchema>;

export async function getPlaceReverificationSummary(): Promise<PlaceReverificationSummary> {
  return rpcClient.call(
    "get_place_reverification_summary_v1",
    {},
    reverificationSummarySchema,
    "Kunde inte läsa den senaste kontrollen.",
  );
}

export async function markPlaceMaintenanceWorkItemNeedsOsm(
  kind: PlaceMaintenanceKind,
  workItemId: string,
): Promise<void> {
  await rpcClient.call(
    "mark_place_maintenance_work_item_needs_osm_v1",
    { _kind: kind, _work_item_id: workItemId },
    z.literal("needs_osm"),
    "Kunde inte markera ärendet för OSM-arbete.",
  );
}

export async function dismissPlaceMaintenanceWorkItem(
  kind: PlaceMaintenanceKind,
  workItemId: string,
  reason: PlaceMaintenanceDismissalReason,
): Promise<void> {
  await rpcClient.call(
    "dismiss_place_maintenance_work_item_v1",
    { _kind: kind, _work_item_id: workItemId, _reason: reason },
    z.literal("dismissed"),
    "Kunde inte avfärda underhållsärendet.",
  );
}

export async function resolvePlaceMaintenanceWorkItem(
  kind: PlaceMaintenanceKind,
  workItemId: string,
): Promise<void> {
  await rpcClient.call(
    "resolve_place_maintenance_work_item_v2",
    { _kind: kind, _work_item_id: workItemId },
    z.literal("resolved"),
    "Kunde inte markera underhållsärendet som löst.",
  );
}

export const PLACE_MAINTENANCE_KIND_LABEL: Record<PlaceMaintenanceKind, string> = {
  improvement_candidate: "Manuellt tillagt",
  reported_error: "Användarrapport",
};

export const PLACE_MAINTENANCE_ISSUE_LABEL: Record<PlaceMaintenanceIssueCategory, string> = {
  unmatched_verified_manual: "Behöver kartkontroll",
  missing_in_source: "Saknas i OpenStreetMap",
  source_conflict: "Skiljer sig från OpenStreetMap",
  source_value_removed: "Borttaget ur OpenStreetMap",
  shared_fact_conflict: "Två olika uppgifter",
  source_unavailable: "Hittas inte i kartkällan",
  missing_in_osm: "Saknas i OpenStreetMap",
  closed_or_replaced: "Kan ha stängt eller ersatts",
  wrong_name: "Fel namn",
  wrong_address: "Fel adress eller kartposition",
  wrong_website: "Fel webbplats",
  wrong_opening_hours: "Fel öppettider",
  duplicate: "Möjlig dubblett",
  other: "Annat platsdatafel",
};

export const PLACE_MAINTENANCE_DISMISSAL_LABEL: Record<PlaceMaintenanceDismissalReason, string> = {
  not_relevant: "Inte relevant",
  insufficient_evidence: "Otillräckligt underlag",
  not_food_place: "Inte ett matställe",
  already_handled: "Redan hanterat",
};
