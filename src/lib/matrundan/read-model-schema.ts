// Formatet som databasens läsmodeller svarar med, beskrivet en gång. Appens
// typer härleds härifrån, e2e-testernas låtsasbackend bygger på samma typer och
// kontraktstestet i tests/contract validerar de riktiga svaren mot schemana.
// Appen kontrollerar inte svaren medan den körs: den importerar bara typerna.
import { z } from "zod";

const reviewModel = z.enum([
  "food_v0_overall",
  "food_v0_3d",
  "food_v1_takeaway",
  "food_v1_quick",
  "food_v1_atmosphere",
]);
const visitMeal = z.enum(["frukost", "lunch", "fika", "middag", "dryck", "kväll"]);

const reviewRow = z.object({
  id: z.string(),
  userId: z.string(),
  overall: z.number().nullable(),
  taste: z.number().nullable(),
  value: z.number().nullable(),
  service: z.number().nullable(),
  atmosphere: z.number().nullable().optional(),
  reviewModel: reviewModel.nullable().optional(),
  comment: z.string().nullable(),
  ratingVisible: z.boolean(),
  commentVisible: z.boolean(),
});

const visitPhotoRow = z.object({
  revision: z.string().nullable().optional(),
  /** Bilder som gruppen själv äger. */
  storagePath: z.string().optional(),
  /** Bilder från ett delat besök, som levereras utan sökväg. */
  deliveryToken: z.string().optional(),
  uploadedBy: z.string(),
  mimeType: z.string(),
  byteSize: z.number(),
  width: z.number(),
  height: z.number(),
  createdAt: z.string().optional(),
  updatedAt: z.string(),
});

const visitRow = z.object({
  id: z.string(),
  placeId: z.string(),
  date: z.string(),
  meal: visitMeal,
  isTakeaway: z.boolean().optional(),
  createdBy: z.string(),
  linkType: z.enum(["original", "shared"]),
  linkedBy: z.string(),
  linkedAt: z.string(),
  externalParticipantCount: z.number(),
  countsForProgression: z.boolean(),
  participantIds: z.array(z.string()),
  currentUserParticipationStatus: z.string().optional(),
  participants: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      avatar: z.string().nullable(),
      avatarImage: z.string().nullable(),
      status: z.enum(["active", "left", "guest"]),
    }),
  ),
  reviews: z.array(reviewRow),
  photos: z.array(visitPhotoRow).optional(),
  photo: visitPhotoRow.nullable(),
});

const nextStopDateProposalRow = z.object({
  id: z.string(),
  placeId: z.string(),
  date: z.string(),
  time: z.string().nullable(),
  createdBy: z.string(),
  status: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  confirmedAt: z.string().nullable(),
  confirmedBy: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancelledBy: z.string().nullable(),
  responses: z.array(
    z.object({
      memberId: z.string(),
      response: z.string(),
      updatedAt: z.string(),
    }),
  ),
});

const nextStopStateRow = z.object({
  revision: z.number(),
  plannedDate: z.string().nullable(),
  plannedTime: z.string().nullable(),
  selectedPlaceId: z.string().nullable(),
  proposals: z.array(
    z.object({
      id: z.string(),
      placeId: z.string(),
      proposedBy: z.string().nullable(),
      comment: z.string().nullable().optional(),
      createdAt: z.string(),
      supports: z.array(
        z.object({
          memberId: z.string(),
          updatedAt: z.string(),
        }),
      ),
    }),
  ),
});

const groupStatePlace = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  canonicalCategory: z.string().optional(),
  categoryOverride: z.string().nullable().optional(),
  cuisines: z.array(z.string()),
  canonicalCuisines: z.array(z.string()).optional(),
  cuisinesOverride: z.array(z.string()).nullable().optional(),
  symbolOverride: z.string().nullable().optional(),
  occasions: z.array(z.string()),
  address: z.string(),
  area: z.string().nullable(),
  city: z.string(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  website: z.string().nullable().optional(),
  canonicalWebsite: z.string().nullable().optional(),
  websiteOverride: z.string().nullable().optional(),
  sources: z
    .array(
      z.object({
        provider: z.string(),
        providerPlaceId: z.string(),
        status: z.string(),
        firstSeenAt: z.string().nullable().optional(),
        lastSeenAt: z.string().nullable().optional(),
        validFrom: z.string().nullable().optional(),
        validTo: z.string().nullable().optional(),
      }),
    )
    .optional(),
  photo: z.string().nullable(),
  notes: z.string().nullable(),
  addedBy: z.string(),
  addedAt: z.string(),
  origin: z.string(),
  collectionStatus: z.string().optional(),
  archivedAt: z.string().nullable().optional(),
  archivedBy: z.string().nullable().optional(),
});

/** Gruppens läsmodell, `CURRENT_GROUP_STATE_RPC` och `PREVIOUS_GROUP_STATE_RPC`. */
export const groupStatePayloadSchema = z.object({
  currentUserId: z.string(),
  group: z.object({
    id: z.string(),
    name: z.string(),
    emoji: z.string().nullable(),
    city: z.string(),
    createdAt: z.string(),
    ownerId: z.string(),
    lifecycleStatus: z.string().optional(),
    archivedAt: z.string().nullable().optional(),
    archivedBy: z.string().nullable().optional(),
    sharedVisitsCountForProgression: z.boolean(),
    defaultSearchRadiusKm: z.number().optional(),
    searchAreas: z
      .array(
        z.object({
          id: z.string(),
          label: z.string(),
          lat: z.number(),
          lng: z.number(),
          provider: z.string(),
          placeId: z.string(),
          searchMode: z.string().optional(),
          resultType: z.string().nullable().optional(),
        }),
      )
      .optional(),
    homeLocation: z
      .object({
        label: z.string(),
        verified: z.boolean(),
        lat: z.number().optional(),
        lng: z.number().optional(),
        provider: z.string().optional(),
        placeId: z.string().optional(),
      })
      .nullable(),
  }),
  members: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      avatar: z.string().nullable(),
      avatarImage: z.string().nullable(),
      role: z.string(),
    }),
  ),
  places: z.array(groupStatePlace),
  visits: z.array(visitRow),
  favorites: z.array(z.object({ memberId: z.string(), placeId: z.string() })),
  activity: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      memberId: z.string(),
      placeId: z.string().nullable(),
      visitId: z.string().nullable(),
      at: z.string(),
      text: z.string(),
    }),
  ),
  nextPlaceId: z.string().nullable(),
  nextStopDateProposal: nextStopDateProposalRow.nullable(),
  nextStop: nextStopStateRow.nullable().optional(),
});

export type GroupStatePayload = z.infer<typeof groupStatePayloadSchema>;
export type GroupStateVisitRow = z.infer<typeof visitRow>;
export type NextStopDateProposalRow = z.infer<typeof nextStopDateProposalRow>;
export type NextStopStateRow = z.infer<typeof nextStopStateRow>;

/** En rad ur `list_user_groups_v4b`. */
export const userGroupRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  emoji: z.string().nullable(),
  description: z.string().nullable(),
  memberPreviewNames: z.array(z.string()),
  otherMemberCount: z.number(),
  role: z.enum(["owner", "admin", "member"]),
  lifecycleStatus: z.enum(["active", "archived"]),
});

export type UserGroupRow = z.infer<typeof userGroupRowSchema>;
