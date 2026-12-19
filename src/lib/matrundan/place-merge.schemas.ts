import { z } from "zod";

const id = z.string().uuid();
const pair = z.object({ manualPlaceId: id, externalPlaceId: id }).strict();
function distinctPlaces(value: z.infer<typeof pair>) {
  return value.manualPlaceId !== value.externalPlaceId;
}

// Only the session and a fresh server lookup may supply actor, role and source.
export const placeMergeRequestSchema = pair.extend({ groupId: id }).strict().refine(distinctPlaces);

const side = z.enum(["manual", "external"]);
const decisions = z
  .object({
    notes: z
      .union([
        z.literal("both"),
        z.object({ combined: z.string().trim().min(1).max(2000) }).strict(),
      ])
      .optional(),
    occasions: side.optional(),
    category: side.optional(),
    cuisines: side.optional(),
    symbol: side.optional(),
    website: side.optional(),
    openingHours: side.optional(),
    nextStop: side.optional(),
    collectionStatus: side.optional(),
  })
  .strict();

// A group-scoped review handle binds the pair and version on the server.
// A client cannot supply a different pair, a global operation ID or private
// metadata snapshots. The DB checks exact required fields again under lock.
const review = z.object({ groupId: id, reviewId: id, version: id }).strict();
export const placeMergeActionSchema = z.discriminatedUnion("action", [
  review.extend({ action: z.literal("suggest") }).strict(),
  review.extend({ action: z.literal("confirm"), decisions }).strict(),
]);

const place = z
  .object({
    placeId: id,
    name: z.string().trim().min(1),
    address: z.string(),
    city: z.string(),
    lat: z.number().finite().min(-90).max(90),
    lng: z.number().finite().min(-180).max(180),
  })
  .strict();
const conflict = decisions.keyof();
const comparison = <T extends z.ZodTypeAny>(value: T) =>
  z.object({ manual: value, external: value }).strict();
const schedule = z
  .object({
    partiallyParsed: z.boolean().optional(),
    days: z
      .array(
        z
          .object({
            code: z.enum(["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]),
            label: z.string().optional(),
            closed: z.boolean(),
            known: z.boolean(),
            intervals: z.array(z.string().max(40)),
          })
          .strict(),
      )
      .length(7),
  })
  .strict();
const choices = z
  .object({
    notes: comparison(z.string()),
    occasions: comparison(z.array(z.string())),
    category: comparison(z.string()),
    cuisines: comparison(z.array(z.string())),
    symbol: comparison(z.string()),
    website: comparison(z.string()),
    openingHours: comparison(schedule),
    collectionStatus: comparison(z.enum(["active", "archived"])),
  })
  .partial()
  .strict();

const ready = z
  .object({
    status: z.literal("ready"),
    reviewId: id,
    version: id,
    manual: place,
    external: place,
    action: z.enum(["suggest", "confirm"]),
    conflicts: z.array(conflict),
    choices,
  })
  .strict();
const done = z.object({ placeId: id }).strict();

// A pending operation has one public shape regardless of which condition
// prevents completion. Never forward a raw database error to the browser.
export const placeMergeResultSchema = z
  .discriminatedUnion("status", [
    ready,
    z.object({ status: z.literal("review_required") }).strict(),
    z.object({ status: z.literal("stale") }).strict(),
    z.object({ status: z.literal("identity_conflict") }).strict(),
    done.extend({ status: z.literal("merged") }).strict(),
    done.extend({ status: z.literal("already_merged") }).strict(),
  ])
  .refine(
    (value) =>
      value.status !== "ready" ||
      (value.manual.placeId !== value.external.placeId &&
        Object.keys(value.choices).length === value.conflicts.length &&
        value.conflicts.every((key) => Object.hasOwn(value.choices, key)) &&
        new Set(value.conflicts).size === value.conflicts.length &&
        (value.action === "confirm" || value.conflicts.length === 0)),
  );

export const placeMergeOptionsSchema = z.array(
  pair
    .extend({ name: z.string().min(1) })
    .strict()
    .refine(distinctPlaces),
);
export type MergeOption = z.infer<typeof placeMergeOptionsSchema>[number];
export type MergeResult = z.infer<typeof placeMergeResultSchema>;
export type MergeReview = Extract<MergeResult, { status: "ready" }>;
export type MergeDecisions = z.infer<typeof decisions>;
