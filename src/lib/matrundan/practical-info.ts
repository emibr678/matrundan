import { z } from "zod";

import { isOpeningHoursSchedule, type OpeningHoursSchedule } from "./opening-hours";
import { normalizeWebsiteUrl } from "./place-links";
import { rpcClient } from "./rpc-client";

export interface SharedPlaceFact<T> {
  value: T;
  enteredAt: string;
  expiresAt?: string | null;
  confirmed: boolean;
}

export interface SharedPlaceFacts {
  website: SharedPlaceFact<string> | null;
  openingHours: SharedPlaceFact<OpeningHoursSchedule> | null;
}

export interface GroupPlacePracticalInfo {
  websiteOverride: string | null;
  openingHoursOverride: OpeningHoursSchedule | null;
  sourceUrl: string | null;
  sourceNote: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
  /** Gemensamma uppgifter för stället, utan källa, grupp eller medlem. */
  sharedFacts: SharedPlaceFacts;
}

export interface GroupPlacePracticalInfoHistoryEntry {
  id: string;
  websiteOverride: string | null;
  openingHoursOverride: OpeningHoursSchedule | null;
  sourceUrl: string | null;
  sourceNote: string | null;
  changedByName: string;
  changedAt: string;
}

export interface UpdateGroupPlacePracticalInfoInput {
  websiteOverride: string | null;
  openingHoursOverride: OpeningHoursSchedule | null;
  sourceUrl: string | null;
  sourceNote: string | null;
}

export type PracticalInfoField = "website" | "opening_hours";

/**
 * Utfall per fält när gruppen sparar. Gruppens ändring sparas alltid; delningen
 * är ett tillägg som servern avgör under lås mot exakt det värde som sparades.
 */
export type PracticalInfoSaveOutcome =
  | "unchanged"
  | "cleared"
  | "local"
  | "shared"
  | "already_known"
  | "local_conflict"
  | "local_insufficient";

export interface PracticalInfoSaveResult {
  website: PracticalInfoSaveOutcome;
  openingHours: PracticalInfoSaveOutcome;
  updatedAt: string | null;
}

export interface PracticalInfoSaveOptions {
  shareFields: PracticalInfoField[];
  /** Senast lästa ändringstid; ett äldre formulär avvisas av servern. */
  expectedUpdatedAt: string | null;
}

const openingHoursSchema = z.custom<OpeningHoursSchedule>(isOpeningHoursSchedule);
function emptySharedFacts(): SharedPlaceFacts {
  return { website: null, openingHours: null };
}

const sharedFactsSchema = z
  .object({
    website: z
      .object({
        value: z.string(),
        enteredAt: z.string(),
        confirmed: z.boolean().default(false),
      })
      .nullable()
      .default(null),
    openingHours: z
      .object({
        value: openingHoursSchema,
        enteredAt: z.string(),
        expiresAt: z.string().nullable().default(null),
        confirmed: z.boolean().default(false),
      })
      .nullable()
      .default(null),
  })
  .nullable()
  .default(null)
  .transform((value): SharedPlaceFacts => value ?? emptySharedFacts());

const practicalInfoSchema = z.object({
  websiteOverride: z.string().nullable().default(null),
  openingHoursOverride: openingHoursSchema.nullable().default(null),
  sourceUrl: z.string().nullable().default(null),
  sourceNote: z.string().nullable().default(null),
  updatedBy: z.string().nullable().default(null),
  updatedByName: z.string().nullable().default(null),
  updatedAt: z.string().nullable().default(null),
  sharedFacts: sharedFactsSchema,
});
const saveOutcomeSchema = z.enum([
  "unchanged",
  "cleared",
  "local",
  "shared",
  "already_known",
  "local_conflict",
  "local_insufficient",
]);
const saveResultSchema = z.object({
  website: saveOutcomeSchema,
  openingHours: saveOutcomeSchema,
  updatedAt: z.string().nullable().default(null),
});
const historySchema = z.array(
  z.object({
    id: z.string().uuid(),
    websiteOverride: z.string().nullable().default(null),
    openingHoursOverride: openingHoursSchema.nullable().default(null),
    sourceUrl: z.string().nullable().default(null),
    sourceNote: z.string().nullable().default(null),
    changedByName: z.string(),
    changedAt: z.string(),
  }),
);
const LOCAL_PREFIX = "matrundan.group-place-practical-info.v1";
const LOCAL_HISTORY_PREFIX = "matrundan.group-place-practical-info-history.v1";

function storage(kind: "local" | "session"): Storage | null {
  if (typeof window === "undefined") return null;
  return kind === "session" ? window.sessionStorage : window.localStorage;
}

function localKey(groupId: string, placeId: string): string {
  return `${LOCAL_PREFIX}.${groupId}.${placeId}`;
}

function localHistoryKey(groupId: string, placeId: string): string {
  return `${LOCAL_HISTORY_PREFIX}.${groupId}.${placeId}`;
}

export function normalizeGroupPlacePracticalInfoUpdate(
  input: UpdateGroupPlacePracticalInfoInput,
): UpdateGroupPlacePracticalInfoInput {
  const websiteOverride = normalizeWebsiteUrl(input.websiteOverride) ?? null;
  const sourceNote = input.sourceNote?.trim() || null;
  // Källan anges uttryckligen. Webbplatsen blir aldrig sin egen källa i
  // smyg; delning är ett synligt val i formuläret.
  const sourceUrl = normalizeWebsiteUrl(input.sourceUrl) ?? null;

  return {
    websiteOverride,
    openingHoursOverride: input.openingHoursOverride,
    sourceUrl,
    sourceNote,
  };
}

export function emptyGroupPlacePracticalInfo(): GroupPlacePracticalInfo {
  return {
    websiteOverride: null,
    openingHoursOverride: null,
    sourceUrl: null,
    sourceNote: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
    sharedFacts: emptySharedFacts(),
  };
}

export async function getGroupPlacePracticalInfo(
  groupId: string,
  placeId: string,
): Promise<GroupPlacePracticalInfo> {
  return rpcClient.call(
    "get_group_place_practical_info_v2",
    { _group_id: groupId, _place_id: placeId },
    practicalInfoSchema,
    "Servern returnerade ett oväntat format för gruppens platsinformation.",
  );
}

export async function updateGroupPlacePracticalInfo(
  groupId: string,
  placeId: string,
  input: UpdateGroupPlacePracticalInfoInput,
  options: PracticalInfoSaveOptions,
): Promise<PracticalInfoSaveResult> {
  const normalized = normalizeGroupPlacePracticalInfoUpdate(input);
  return rpcClient.call(
    "update_group_place_practical_info_v2",
    {
      _group_id: groupId,
      _place_id: placeId,
      _website_override: normalized.websiteOverride,
      _opening_hours_override: normalized.openingHoursOverride,
      _source_url: normalized.sourceUrl,
      _source_note: normalized.sourceNote,
      _share_fields: options.shareFields,
      _expected_updated_at: options.expectedUpdatedAt,
    },
    saveResultSchema,
    "Servern returnerade ett oväntat format när uppgifterna sparades.",
  );
}

export async function listGroupPlacePracticalInfoHistory(
  groupId: string,
  placeId: string,
  limit = 5,
): Promise<GroupPlacePracticalInfoHistoryEntry[]> {
  return rpcClient.call(
    "list_group_place_practical_info_history_v1",
    { _group_id: groupId, _place_id: placeId, _limit: limit },
    historySchema,
    "Servern returnerade ett oväntat format för ändringshistoriken.",
  );
}

export function getLocalGroupPlacePracticalInfo(
  groupId: string,
  placeId: string,
  kind: "local" | "session",
): GroupPlacePracticalInfo {
  try {
    const raw = storage(kind)?.getItem(localKey(groupId, placeId));
    if (!raw) return emptyGroupPlacePracticalInfo();
    const parsed = practicalInfoSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : emptyGroupPlacePracticalInfo();
  } catch {
    return emptyGroupPlacePracticalInfo();
  }
}

export function updateLocalGroupPlacePracticalInfo(
  groupId: string,
  placeId: string,
  input: UpdateGroupPlacePracticalInfoInput,
  actor: { id: string; name: string },
  kind: "local" | "session",
): GroupPlacePracticalInfo {
  const normalized = normalizeGroupPlacePracticalInfoUpdate(input);
  const next: GroupPlacePracticalInfo = {
    websiteOverride: normalized.websiteOverride,
    openingHoursOverride: normalized.openingHoursOverride,
    sourceUrl: normalized.sourceUrl,
    sourceNote: normalized.sourceNote,
    updatedBy: actor.id,
    updatedByName: actor.name,
    updatedAt: new Date().toISOString(),
    sharedFacts: emptySharedFacts(),
  };
  storage(kind)?.setItem(localKey(groupId, placeId), JSON.stringify(next));

  const history = listLocalGroupPlacePracticalInfoHistory(groupId, placeId, kind);
  const entry: GroupPlacePracticalInfoHistoryEntry = {
    id: crypto.randomUUID(),
    websiteOverride: next.websiteOverride,
    openingHoursOverride: next.openingHoursOverride,
    sourceUrl: next.sourceUrl,
    sourceNote: next.sourceNote,
    changedByName: actor.name,
    changedAt: next.updatedAt!,
  };
  storage(kind)?.setItem(
    localHistoryKey(groupId, placeId),
    JSON.stringify([entry, ...history].slice(0, 20)),
  );
  window.dispatchEvent(new Event("matrundan:practical-info-changed"));
  return next;
}

export function listLocalGroupPlacePracticalInfoHistory(
  groupId: string,
  placeId: string,
  kind: "local" | "session",
): GroupPlacePracticalInfoHistoryEntry[] {
  try {
    const raw = storage(kind)?.getItem(localHistoryKey(groupId, placeId));
    if (!raw) return [];
    const parsed = historySchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}
