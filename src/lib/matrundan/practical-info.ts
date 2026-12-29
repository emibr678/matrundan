import { z } from "zod";

import { isOpeningHoursSchedule, type OpeningHoursSchedule } from "./opening-hours";
import { normalizeWebsiteUrl } from "./place-links";
import { rpcClient } from "./rpc-client";

export interface SharedPlaceFact<T> {
  value: T;
  enteredAt: string;
}

export interface SharedPlaceFacts {
  website: SharedPlaceFact<string> | null;
  openingHours: SharedPlaceFact<OpeningHoursSchedule> | null;
}

/**
 * En ja- och nej-fråga om en uppgift. Den säger vad som ska kollas, aldrig vem
 * eller vilken grupp uppgiften kommer från.
 * - `check`: gruppen ser redan uppgiften, men ingen annan har bekräftat den
 * - `changed`: någon har lagt in något annat än det gruppen ser
 * - `stillValid`: tiderna är äldre än sex månader
 */
export type PlaceFactQuestion<T> =
  | { id: string; kind: "check" | "changed"; value: T }
  | { id: null; kind: "stillValid"; value: null };

export type PlaceStatusValue = "closed" | "open";

export interface PlaceFactQuestions {
  status: PlaceFactQuestion<PlaceStatusValue> | null;
  website: PlaceFactQuestion<string> | null;
  openingHours: PlaceFactQuestion<OpeningHoursSchedule> | null;
}

export type PlaceFactQuestionField = keyof PlaceFactQuestions;

export interface GroupPlacePracticalInfo {
  /** Gruppens egen uppgift, när det är den som gäller. */
  websiteOverride: string | null;
  openingHoursOverride: OpeningHoursSchedule | null;
  updatedBy: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
  /** När gruppen senast ändrade respektive fält. */
  websiteUpdatedAt: string | null;
  openingHoursUpdatedAt: string | null;
  /** Gemensamma uppgifter för stället, utan källa, grupp eller medlem. */
  sharedFacts: SharedPlaceFacts;
  /** Stället visas som stängt för gott i gruppen. */
  closed: boolean;
  questions: PlaceFactQuestions;
  /** Adressen från kartan som en ägare eller admin har sagt nej till. */
  declinedLocationKey: string | null;
  /** Frågor som besvarats i exempelgruppen. Servern skickar bara obesvarade. */
  answeredQuestionIds: string[];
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
  website: string | null;
  openingHours: OpeningHoursSchedule | null;
}

export type PracticalInfoField = "website" | "opening_hours";

/** Utfall per fält. `local` betyder att länken inte kan visas för andra grupper. */
export type PracticalInfoSaveOutcome =
  "unchanged" | "cleared" | "local" | "shared" | "already_known";

export interface PracticalInfoSaveResult {
  website: PracticalInfoSaveOutcome;
  openingHours: PracticalInfoSaveOutcome;
  updatedAt: string | null;
}

export interface PracticalInfoSaveOptions {
  /** De fält som skrivs. Övriga fält lämnas exakt som de är. */
  fields: PracticalInfoField[];
  /** Ändringstiden när formuläret öppnades; ett äldre formulär avvisas. */
  expectedUpdatedAt: string | null;
  /** Länken fungerade inte när den provades. Då visas den bara i gruppen. */
  websiteUnreachable?: boolean;
}

const openingHoursSchema = z.custom<OpeningHoursSchedule>(isOpeningHoursSchedule);
function emptySharedFacts(): SharedPlaceFacts {
  return { website: null, openingHours: null };
}

export function emptyPlaceFactQuestions(): PlaceFactQuestions {
  return { status: null, website: null, openingHours: null };
}

const sharedFactsSchema = z
  .object({
    website: z.object({ value: z.string(), enteredAt: z.string() }).nullable().default(null),
    openingHours: z
      .object({ value: openingHoursSchema, enteredAt: z.string() })
      .nullable()
      .default(null),
  })
  .nullable()
  .default(null)
  .transform((value): SharedPlaceFacts => value ?? emptySharedFacts());

const stillValidSchema = z.object({
  id: z.null(),
  kind: z.literal("stillValid"),
  value: z.null(),
});
const askedKind = z.enum(["check", "changed"]);
const questionsSchema = z
  .object({
    status: z
      .object({ id: z.string(), kind: askedKind, value: z.enum(["closed", "open"]) })
      .nullable()
      .default(null),
    website: z
      .object({ id: z.string(), kind: askedKind, value: z.string() })
      .nullable()
      .default(null),
    openingHours: z
      .union([
        z.object({ id: z.string(), kind: askedKind, value: openingHoursSchema }),
        stillValidSchema,
      ])
      .nullable()
      .default(null),
  })
  .nullable()
  .default(null)
  .transform((value): PlaceFactQuestions => value ?? emptyPlaceFactQuestions());

export const practicalInfoSchema = z.object({
  websiteOverride: z.string().nullable().default(null),
  openingHoursOverride: openingHoursSchema.nullable().default(null),
  updatedBy: z.string().nullable().default(null),
  updatedByName: z.string().nullable().default(null),
  updatedAt: z.string().nullable().default(null),
  websiteUpdatedAt: z.string().nullable().default(null),
  openingHoursUpdatedAt: z.string().nullable().default(null),
  sharedFacts: sharedFactsSchema,
  closed: z.boolean().default(false),
  questions: questionsSchema,
  declinedLocationKey: z.string().nullable().default(null),
  answeredQuestionIds: z.array(z.string()).default([]),
});
/** Det RPC:n för webbplats och öppettider får svara med innan standardvärden fylls i. */
export type GroupPlacePracticalInfoResponse = z.input<typeof practicalInfoSchema>;

const saveOutcomeSchema = z.enum(["unchanged", "cleared", "local", "shared", "already_known"]);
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

export function emptyGroupPlacePracticalInfo(): GroupPlacePracticalInfo {
  return {
    websiteOverride: null,
    openingHoursOverride: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
    websiteUpdatedAt: null,
    openingHoursUpdatedAt: null,
    sharedFacts: emptySharedFacts(),
    closed: false,
    questions: emptyPlaceFactQuestions(),
    declinedLocationKey: null,
    answeredQuestionIds: [],
  };
}

export async function getGroupPlacePracticalInfo(
  groupId: string,
  placeId: string,
): Promise<GroupPlacePracticalInfo> {
  return rpcClient.call(
    "get_group_place_practical_info_v3",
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
  return rpcClient.call(
    "update_group_place_practical_info_v5",
    {
      _group_id: groupId,
      _place_id: placeId,
      _fields: options.fields,
      _website: normalizeWebsiteUrl(input.website) ?? null,
      _opening_hours: input.openingHours,
      _expected_updated_at: options.expectedUpdatedAt,
      _website_unreachable: options.websiteUnreachable ?? false,
    },
    saveResultSchema,
    "Servern returnerade ett oväntat format när uppgifterna sparades.",
  );
}

/** `outdated` betyder att frågan redan är löst eller har fått en nyare uppgift. */
export async function answerPlaceFactQuestion(
  groupId: string,
  placeId: string,
  questionId: string,
  answer: boolean,
): Promise<"saved" | "outdated"> {
  return rpcClient.call(
    "answer_place_fact_question_v1",
    { _group_id: groupId, _place_id: placeId, _question_id: questionId, _answer: answer },
    z.enum(["saved", "outdated"]),
    "Svaret kunde inte sparas.",
  );
}

export async function answerPlaceHoursStillValid(
  groupId: string,
  placeId: string,
  answer: boolean,
): Promise<void> {
  await rpcClient.callVoid("answer_place_hours_still_valid_v1", {
    _group_id: groupId,
    _place_id: placeId,
    _answer: answer,
  });
}

export async function declinePlaceLocation(
  groupId: string,
  placeId: string,
  locationKey: string,
): Promise<void> {
  await rpcClient.callVoid("decline_place_location_v1", {
    _group_id: groupId,
    _place_id: placeId,
    _location_key: locationKey,
  });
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

function writeLocalGroupPlacePracticalInfo(
  groupId: string,
  placeId: string,
  next: GroupPlacePracticalInfo,
  kind: "local" | "session",
): void {
  storage(kind)?.setItem(localKey(groupId, placeId), JSON.stringify(next));
  window.dispatchEvent(new Event("matrundan:practical-info-changed"));
}

/** Exempelgruppens svar. Ett ja visar uppgiften i gruppen, ett nej ändrar inget. */
export function answerLocalPlaceQuestion(
  groupId: string,
  placeId: string,
  answered: {
    id: string;
    website?: string;
    openingHours?: OpeningHoursSchedule;
    declinedLocationKey?: string;
  },
  kind: "local" | "session",
): void {
  const current = getLocalGroupPlacePracticalInfo(groupId, placeId, kind);
  const now = new Date().toISOString();
  writeLocalGroupPlacePracticalInfo(
    groupId,
    placeId,
    {
      ...current,
      ...(answered.website ? { websiteOverride: answered.website, websiteUpdatedAt: now } : {}),
      ...(answered.openingHours
        ? { openingHoursOverride: answered.openingHours, openingHoursUpdatedAt: now }
        : {}),
      ...(answered.declinedLocationKey
        ? { declinedLocationKey: answered.declinedLocationKey }
        : {}),
      answeredQuestionIds: [...new Set([...current.answeredQuestionIds, answered.id])],
    },
    kind,
  );
}

export function updateLocalGroupPlacePracticalInfo(
  groupId: string,
  placeId: string,
  input: UpdateGroupPlacePracticalInfoInput,
  actor: { id: string; name: string },
  kind: "local" | "session",
  fields: PracticalInfoField[] = ["website", "opening_hours"],
): GroupPlacePracticalInfo {
  const current = getLocalGroupPlacePracticalInfo(groupId, placeId, kind);
  const now = new Date().toISOString();
  const writeWebsite = fields.includes("website");
  const writeHours = fields.includes("opening_hours");
  const websiteOverride = writeWebsite
    ? (normalizeWebsiteUrl(input.website) ?? null)
    : current.websiteOverride;
  const openingHoursOverride = writeHours ? input.openingHours : current.openingHoursOverride;
  const next: GroupPlacePracticalInfo = {
    ...current,
    websiteOverride,
    openingHoursOverride,
    updatedBy: actor.id,
    updatedByName: actor.name,
    updatedAt: now,
    websiteUpdatedAt: writeWebsite ? (websiteOverride ? now : null) : current.websiteUpdatedAt,
    openingHoursUpdatedAt: writeHours
      ? openingHoursOverride
        ? now
        : null
      : current.openingHoursUpdatedAt,
  };

  const history = listLocalGroupPlacePracticalInfoHistory(groupId, placeId, kind);
  const entry: GroupPlacePracticalInfoHistoryEntry = {
    id: crypto.randomUUID(),
    websiteOverride: next.websiteOverride,
    openingHoursOverride: next.openingHoursOverride,
    sourceUrl: null,
    sourceNote: null,
    changedByName: actor.name,
    changedAt: next.updatedAt!,
  };
  storage(kind)?.setItem(
    localHistoryKey(groupId, placeId),
    JSON.stringify([entry, ...history].slice(0, 20)),
  );
  writeLocalGroupPlacePracticalInfo(groupId, placeId, next, kind);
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
