/**
 * Applikationstillstånd för Matrundan.
 *
 * Stöder två lägen sida vid sida:
 * - demo: samma domänlogik körs lokalt. Exempelgruppen sparas i sessionStorage
 *   och testsandboxen kan leva i localStorage.
 * - live: state kommer från Supabase (via live-repository) och alla
 *   skrivningar går genom SECURITY DEFINER-RPC:er. Efter en lyckad
 *   live-mutation kallar vi onLiveMutation() så att AppShell kan
 *   ladda om gruppens data.
 */

import * as React from "react";
import { toast } from "sonner";
import { DEMO_STATE } from "./demo-data";
import { normalizeFoodTags } from "./food-tags";
import { normalizeOccasionClassification } from "./occasions";
import {
  canUpgradeReviewModelWithAtmosphere,
  deriveReviewOverall,
  effectiveReviewModel,
  effectiveReviewOverall,
  reviewModelForContext,
  reviewModelIncludesAtmosphere,
  reviewModelUsesDetailedRatings,
  reviewRatingsComplete,
} from "./review-model";
import {
  archiveGroup as liveArchiveGroup,
  archiveGroupPlace as liveArchiveGroupPlace,
  reactivateGroup as liveReactivateGroup,
  restoreGroupPlace as liveRestoreGroupPlace,
  setGroupPlaceClosed as liveSetGroupPlaceClosed,
  updateGroupPlaceMetadata as liveUpdateGroupPlaceMetadata,
  setGroupPlaceOccasionsIfMissing as liveSetGroupPlaceOccasionsIfMissing,
  updateOwnReview as liveUpdateOwnReview,
  upgradeOwnReviewModel as liveUpgradeOwnReviewModel,
  type GroupPlaceMetadataInput,
  type ReviewEditInput,
  type ReviewModelUpgradeInput,
} from "./live-admin-4b";
import {
  liveCreateOrLinkProviderPlace,
  liveCreatePlace,
  liveCreateVisitWithReview,
  liveDeleteOriginalVisit,
  liveSetNextPlace,
  liveToggleFavorite,
  liveUpdateVisit,
  type VisitEditMutationInput,
  type VisitMutationInput,
} from "./live-mutations";
import type {
  Activity,
  AppState,
  Occasion,
  Place,
  PlaceCategory,
  Visit,
  VisibleReview,
} from "./types";
import { placeOverallRating } from "./place-rating-aspects";
import { APP_VERSION } from "./version";
import { selectVisitComment } from "./visit-comment";
import { visitHasScore, visitMealHasScore } from "./visit-context";
import { canDeleteOriginalVisit } from "./visit-permissions";
import {
  applyPreparedVisitPhotoToDemoState,
  blobToDataUrl,
  canAddOrReplaceVisitPhoto,
  canDeleteVisitPhoto,
  getVisitPhotos,
  liveDeleteVisitPhoto,
  liveSaveVisitPhoto,
  type PreparedVisitPhoto,
  photoKey,
  representativeVisitPhoto,
} from "./visit-photo";

const STORAGE_KEY = "matrundan.state.v1";
type DemoPersistence = "local" | "session";

function demoStorage(kind: DemoPersistence): Storage | null {
  if (typeof window === "undefined") return null;
  return kind === "session" ? window.sessionStorage : window.localStorage;
}

function nameOf(state: AppState, memberId: string) {
  return state.members.find((member) => member.id === memberId)?.name ?? "Någon";
}

function avg(values: number[]): number | undefined {
  if (!values.length) return undefined;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function aggregateVisit(visit: Visit): Visit {
  const sourceReviews = visit.visibleReviews ?? [];
  const reviews = sourceReviews.filter((review) => visit.participantIds.includes(review.userId));
  const rated = visitHasScore(visit)
    ? reviews.flatMap((review) => {
        const overall = effectiveReviewOverall(review, visit.isTakeaway === true);
        return review.ratingVisible && overall != null ? [{ review, overall }] : [];
      })
    : [];
  const comment = selectVisitComment(reviews, visit.participantIds);

  if (!rated.length) {
    return {
      ...visit,
      visibleReviews: sourceReviews,
      overall: 0,
      taste: undefined,
      value: undefined,
      service: undefined,
      atmosphere: undefined,
      comment: comment?.text,
      commentAuthorId: comment?.authorId,
    };
  }

  return {
    ...visit,
    visibleReviews: sourceReviews,
    overall: avg(rated.map((item) => item.overall)) ?? 0,
    taste: avg(
      rated.map((item) => item.review.taste).filter((value): value is number => value != null),
    ),
    value: avg(
      rated.map((item) => item.review.value).filter((value): value is number => value != null),
    ),
    service: avg(
      rated.map((item) => item.review.service).filter((value): value is number => value != null),
    ),
    atmosphere: avg(
      rated
        .filter(({ review }) =>
          reviewModelIncludesAtmosphere(
            effectiveReviewModel(review.reviewModel, visit.isTakeaway === true),
          ),
        )
        .map((item) => item.review.atmosphere)
        .filter((value): value is number => value != null),
    ),
    comment: comment?.text,
    commentAuthorId: comment?.authorId,
  };
}

function normalizePlace(place: Place): Place {
  const canonicalCuisines = normalizeFoodTags(place.canonicalCuisines ?? place.cuisines);
  const cuisinesOverride =
    place.cuisinesOverride == null ? null : normalizeFoodTags(place.cuisinesOverride);
  return {
    ...place,
    canonicalCategory: place.canonicalCategory ?? place.category,
    categoryOverride: place.categoryOverride ?? null,
    canonicalCuisines,
    cuisinesOverride,
    cuisines: cuisinesOverride ?? canonicalCuisines,
    occasions: normalizeOccasionClassification(place.occasions ?? []),
    collectionStatus: place.collectionStatus ?? "active",
    archivedAt: place.archivedAt ?? null,
    archivedBy: place.archivedBy ?? null,
  };
}

function normalizeDemoState(input: AppState): AppState {
  const places = input.places.map(normalizePlace);
  const visits = input.visits.map((visit) => {
    const scored = visitHasScore(visit);
    const fallbackReview: VisibleReview | null =
      scored && visit.overall > 0
        ? {
            id: `demo-review-${visit.id}-${visit.createdBy}`,
            userId: visit.createdBy,
            overall: visit.overall,
            taste: visit.taste ?? null,
            value: visit.value ?? null,
            service: visit.service ?? null,
            atmosphere: visit.atmosphere ?? null,
            reviewModel: null,
            comment: visit.comment ?? null,
            ratingVisible: true,
            commentVisible: true,
          }
        : visit.comment?.trim()
          ? {
              id: `demo-review-${visit.id}-${visit.createdBy}`,
              userId: visit.createdBy,
              overall: null,
              taste: null,
              value: null,
              service: null,
              atmosphere: null,
              reviewModel: null,
              comment: visit.comment,
              ratingVisible: false,
              commentVisible: true,
            }
          : null;
    const reviews: VisibleReview[] =
      visit.visibleReviews && visit.visibleReviews.length > 0
        ? visit.visibleReviews
        : fallbackReview
          ? [fallbackReview]
          : [];
    return aggregateVisit({ ...visit, visibleReviews: reviews });
  });
  return {
    ...input,
    version: APP_VERSION,
    group: {
      ...input.group,
      lifecycleStatus: input.group.lifecycleStatus ?? "active",
      archivedAt: input.group.archivedAt ?? null,
      archivedBy: input.group.archivedBy ?? null,
    },
    places,
    visits,
  };
}

function assertDemoWritable(state: AppState, demoReadOnly: boolean) {
  if (demoReadOnly) throw new Error("Den här demon kan bara läsas.");
  if (state.group.lifecycleStatus === "archived") {
    throw new Error("Gruppen är arkiverad och kan bara läsas.");
  }
}

interface StoreContextValue {
  refreshAfterPlaceMerge: (groupId: string) => Promise<void>;
  /**
   * Läser om den aktiva gruppen i live-läge efter ett fel med okänt utfall.
   * Kastar om läsningen inte gick, så att ingen ny skrivning görs på gammal data.
   */
  refreshLive: () => Promise<void>;
  state: AppState;
  mode: "demo" | "live";
  demoReadOnly: boolean;
  submitting: boolean;
  addPlace: (input: Omit<Place, "id" | "addedAt">) => Promise<Place>;
  addProviderPlace: (input: {
    provider: string;
    providerPlaceId: string;
    place: Omit<Place, "id" | "addedAt">;
    raw: unknown;
    canonicalPlaceId?: string;
    choice?: "auto" | "link" | "separate";
    decisions?: import("./place-discovery").CandidateDecision[];
    providerVersion?: string;
    identityPlaceId?: string;
  }) => Promise<Place>;
  toggleFavorite: (placeId: string) => Promise<void>;
  addVisit: (visit: VisitMutationInput) => Promise<Visit>;
  updateVisit: (visitId: string, input: VisitEditMutationInput) => Promise<void>;
  saveVisitPhoto: (
    visitId: string,
    prepared: PreparedVisitPhoto,
    visitSnapshot: Visit,
    replace?: string,
  ) => Promise<string>;
  deleteVisitPhoto: (visitId: string, revision: string) => Promise<void>;
  deleteVisit: (visitId: string) => Promise<void>;
  setNext: (placeId: string | null) => Promise<void>;
  archiveGroup: () => Promise<void>;
  reactivateGroup: () => Promise<void>;
  archivePlace: (placeId: string) => Promise<void>;
  restorePlace: (placeId: string) => Promise<void>;
  /** Stängt för gott eller Öppet igen. Besök, betyg och planering ändras inte. */
  setPlaceClosed: (placeId: string, closed: boolean) => Promise<void>;
  updatePlaceMetadata: (placeId: string, input: GroupPlaceMetadataInput) => Promise<void>;
  /** Sparar Typ av upplevelse bara om den saknas och returnerar den typ som gäller. */
  setPlaceOccasionsIfMissing: (placeId: string, occasions: Occasion[]) => Promise<Occasion[]>;
  updateOwnReview: (reviewId: string, input: ReviewEditInput) => Promise<void>;
  upgradeOwnReviewModel: (reviewId: string, input: ReviewModelUpgradeInput) => Promise<void>;
  resetDemo: () => void;
  getPlace: (id: string) => Place | undefined;
  memberById: (id: string) => AppState["members"][number] | undefined;
  visitsFor: (placeId: string) => Visit[];
  avgRating: (placeId: string) => { overall: number; count: number };
  isFavorite: (placeId: string) => boolean;
  hasVisited: (placeId: string, memberId?: string) => boolean;
  statusOf: (placeId: string) => "nytt-for-mig" | "nytt-for-gruppen" | "alla-provat" | "delvis";
  visitedCounts: (placeId: string) => { visited: number; total: number };
  proposerOfNext: () => string | undefined;
  categoryCounts: () => Record<PlaceCategory, number>;
  occasionCounts: () => Record<Occasion, number>;
}

const StoreContext = React.createContext<StoreContextValue | null>(null);

export function StoreProvider({
  children,
  mode = "demo",
  demoReadOnly = false,
  demoPersistence = "local",
  demoStorageKey = STORAGE_KEY,
  initialState,
  onLiveMutation,
  onLiveReload,
  activeGroupId,
}: {
  children: React.ReactNode;
  mode?: "demo" | "live";
  demoReadOnly?: boolean;
  demoPersistence?: DemoPersistence;
  demoStorageKey?: string;
  initialState?: AppState;
  onLiveMutation?: () => Promise<void> | void;
  /** Läser om gruppen och kastar om det inte gick. */
  onLiveReload?: () => Promise<void>;
  activeGroupId?: string | null;
}) {
  const baseDemoState = React.useMemo(
    () => normalizeDemoState(initialState ?? DEMO_STATE),
    [initialState],
  );
  const [state, setState] = React.useState<AppState>(() =>
    mode === "demo" ? baseDemoState : (initialState ?? DEMO_STATE),
  );
  const [hydrated, setHydrated] = React.useState(mode === "live" || demoReadOnly);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (mode === "live" && initialState) setState(initialState);
    if (mode === "demo" && demoReadOnly) {
      setState(baseDemoState);
      setHydrated(true);
    }
  }, [mode, demoReadOnly, initialState, baseDemoState]);

  React.useEffect(() => {
    if (mode !== "demo" || demoReadOnly) return;
    try {
      const raw = demoStorage(demoPersistence)?.getItem(demoStorageKey);
      setState(raw ? normalizeDemoState(JSON.parse(raw) as AppState) : baseDemoState);
    } catch {
      setState(baseDemoState);
    }
    setHydrated(true);
  }, [mode, demoReadOnly, demoPersistence, demoStorageKey, baseDemoState]);

  React.useEffect(() => {
    if (!hydrated || mode !== "demo" || demoReadOnly) return;
    try {
      demoStorage(demoPersistence)?.setItem(demoStorageKey, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [state, hydrated, mode, demoReadOnly, demoPersistence, demoStorageKey]);

  const onLiveMutationRef = React.useRef(onLiveMutation);
  const onLiveReloadRef = React.useRef(onLiveReload);
  onLiveReloadRef.current = onLiveReload;
  const activeGroupIdRef = React.useRef(activeGroupId);
  React.useEffect(() => {
    onLiveMutationRef.current = onLiveMutation;
  }, [onLiveMutation]);
  React.useEffect(() => {
    activeGroupIdRef.current = activeGroupId;
  }, [activeGroupId]);

  const runLive = React.useCallback(async <T,>(operation: (groupId: string) => Promise<T>) => {
    const groupId = activeGroupIdRef.current;
    if (!groupId) throw new Error("Ingen aktiv grupp.");
    setSubmitting(true);
    try {
      const result = await operation(groupId);
      await Promise.resolve(onLiveMutationRef.current?.());
      return result;
    } finally {
      setSubmitting(false);
    }
  }, []);

  const value = React.useMemo<StoreContextValue>(() => {
    const pushActivity = (current: AppState, activity: Activity): AppState => ({
      ...current,
      activity: [activity, ...current.activity].slice(0, 50),
    });

    return {
      state,
      mode,
      demoReadOnly,
      submitting,

      refreshLive: async () => {
        if (mode !== "live") return;
        const reload = onLiveReloadRef.current ?? onLiveMutationRef.current;
        await reload?.();
      },

      refreshAfterPlaceMerge: async (groupId) => {
        if (mode === "live" && groupId === activeGroupIdRef.current) {
          await onLiveMutationRef.current?.();
        }
      },

      addPlace: async (input) => {
        const normalizedInput = {
          ...input,
          cuisines: normalizeFoodTags(input.cuisines ?? []),
          occasions: normalizeOccasionClassification(input.occasions ?? []),
        };
        if (mode === "live") {
          const id = await runLive((groupId) => liveCreatePlace(groupId, normalizedInput));
          return {
            ...normalizedInput,
            id,
            addedAt: new Date().toISOString(),
          } as Place;
        }

        assertDemoWritable(state, demoReadOnly);
        const existing = state.places.find(
          (place) =>
            place.name.trim().toLocaleLowerCase("sv") ===
              normalizedInput.name.trim().toLocaleLowerCase("sv") &&
            place.address.trim().toLocaleLowerCase("sv") ===
              normalizedInput.address.trim().toLocaleLowerCase("sv"),
        );
        if (existing?.collectionStatus === "active") {
          throw new Error("Ett ställe med samma namn och adress finns redan i gruppen.");
        }
        if (existing) {
          const restored: Place = {
            ...existing,
            collectionStatus: "active",
            archivedAt: null,
            archivedBy: null,
          };
          setState((current) => ({
            ...current,
            places: current.places.map((place) => (place.id === existing.id ? restored : place)),
          }));
          return restored;
        }

        const place: Place = {
          ...normalizedInput,
          id: `p-${Date.now()}`,
          addedAt: new Date().toISOString(),
          canonicalCategory: normalizedInput.category,
          categoryOverride: null,
          canonicalCuisines: normalizedInput.cuisines,
          cuisinesOverride: null,
          collectionStatus: "active",
          archivedAt: null,
          archivedBy: null,
        };
        setState((current) =>
          pushActivity(
            { ...current, places: [place, ...current.places] },
            {
              id: `a-${Date.now()}`,
              kind: "added",
              memberId: current.currentUserId,
              placeId: place.id,
              at: place.addedAt,
              text: `${nameOf(current, current.currentUserId)} la till ${place.name}`,
              target: { kind: "place", placeId: place.id },
            },
          ),
        );
        return place;
      },

      addProviderPlace: async ({
        provider,
        providerPlaceId,
        place,
        raw,
        canonicalPlaceId,
        choice,
        decisions,
        providerVersion,
        identityPlaceId,
      }) => {
        if (mode !== "live") {
          throw new Error("Extern platssök är bara tillgänglig i live-läge (inloggad).");
        }
        const normalizedPlace = {
          ...place,
          cuisines: normalizeFoodTags(place.cuisines ?? []),
          occasions: normalizeOccasionClassification(place.occasions ?? []),
        };
        const id = await runLive((groupId) =>
          liveCreateOrLinkProviderPlace(groupId, {
            provider,
            providerPlaceId,
            name: normalizedPlace.name,
            category: normalizedPlace.category,
            cuisines: normalizedPlace.cuisines,
            occasions: normalizedPlace.occasions ?? [],
            address: normalizedPlace.address ?? "",
            area: normalizedPlace.area,
            city: normalizedPlace.city ?? "",
            lat: normalizedPlace.lat,
            lng: normalizedPlace.lng,
            notes: normalizedPlace.notes,
            photo: normalizedPlace.photo,
            raw,
            canonicalPlaceId,
            choice,
            decisions,
            providerVersion,
            identityPlaceId,
          }),
        );
        return {
          ...normalizedPlace,
          id,
          addedAt: new Date().toISOString(),
        } as Place;
      },

      toggleFavorite: async (placeId) => {
        if (mode === "live") {
          await runLive((groupId) => liveToggleFavorite(groupId, placeId));
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        if (state.places.find((place) => place.id === placeId)?.collectionStatus === "archived") {
          throw new Error("Lägg tillbaka matstället innan du ändrar favoriten.");
        }
        setState((current) => {
          const exists = current.favorites.find(
            (favorite) =>
              favorite.memberId === current.currentUserId && favorite.placeId === placeId,
          );
          return {
            ...current,
            favorites: exists
              ? current.favorites.filter(
                  (favorite) =>
                    !(favorite.memberId === current.currentUserId && favorite.placeId === placeId),
                )
              : [...current.favorites, { memberId: current.currentUserId, placeId }],
          };
        });
      },

      addVisit: async (visitInput) => {
        if (mode === "live") {
          const id = await runLive((groupId) => liveCreateVisitWithReview(groupId, visitInput));
          return { ...visitInput, id } as Visit;
        }
        assertDemoWritable(state, demoReadOnly);
        const currentPlace = state.places.find((place) => place.id === visitInput.placeId);
        if (currentPlace?.collectionStatus === "archived") {
          throw new Error("Lägg tillbaka matstället innan ett nytt besök registreras.");
        }
        const timestamp = Date.now();
        const scored = visitHasScore(visitInput);
        const hasNewDimensions =
          scored &&
          [visitInput.taste, visitInput.value, visitInput.service, visitInput.atmosphere].some(
            (rating) => rating != null && rating > 0,
          );
        const normalizedReviewOccasions = normalizeOccasionClassification(
          visitInput.reviewOccasions ?? [],
        );
        const reviewOccasions = currentPlace?.occasions?.length
          ? currentPlace.occasions
          : normalizedReviewOccasions;
        const reviewModel = hasNewDimensions
          ? reviewModelForContext({
              isTakeaway: visitInput.isTakeaway === true,
              occasions: reviewOccasions,
            })
          : null;

        if (
          hasNewDimensions &&
          (!reviewModel ||
            !reviewRatingsComplete(reviewModel, {
              taste: visitInput.taste ?? 0,
              value: visitInput.value ?? 0,
              service: visitInput.service ?? 0,
              atmosphere: visitInput.atmosphere ?? 0,
            }))
        ) {
          throw new Error(
            reviewModel ? "Sätt alla relevanta betyg." : "Välj typ av upplevelse först.",
          );
        }

        const derivedOverall = reviewModel
          ? deriveReviewOverall(reviewModel, {
              taste: visitInput.taste ?? 0,
              value: visitInput.value ?? 0,
              service: visitInput.service ?? 0,
              atmosphere: visitInput.atmosphere ?? 0,
            })
          : null;
        const legacyReview = scored && !hasNewDimensions && visitInput.overall > 0;
        const review: VisibleReview | null =
          hasNewDimensions || legacyReview || Boolean(visitInput.comment?.trim())
            ? {
                id: `demo-review-${timestamp}`,
                userId: state.currentUserId,
                overall: derivedOverall ?? (legacyReview ? visitInput.overall : null),
                taste: scored ? (visitInput.taste ?? null) : null,
                value: scored ? (visitInput.value ?? null) : null,
                service: scored ? (visitInput.service ?? null) : null,
                atmosphere: scored && reviewModel ? (visitInput.atmosphere ?? null) : null,
                reviewModel,
                comment: visitInput.comment ?? null,
                ratingVisible: hasNewDimensions || legacyReview,
                commentVisible: true,
              }
            : null;
        const { reviewOccasions: _writeHint, ...visitData } = visitInput;
        const visit = aggregateVisit({
          ...visitData,
          id: `v-${timestamp}`,
          visibleReviews: review ? [review] : [],
        });
        setState((current) => {
          const place = current.places.find((item) => item.id === visit.placeId);
          const nextPlaces =
            hasNewDimensions && place?.occasions.length === 0 && reviewOccasions.length > 0
              ? current.places.map((item) =>
                  item.id === visit.placeId ? { ...item, occasions: reviewOccasions } : item,
                )
              : current.places;
          return pushActivity(
            {
              ...current,
              places: nextPlaces,
              visits: [visit, ...current.visits],
              nextPlaceId: current.nextPlaceId === visit.placeId ? null : current.nextPlaceId,
            },
            {
              id: `a-${timestamp}`,
              kind: "visited",
              memberId: current.currentUserId,
              placeId: visit.placeId,
              visitId: visit.id,
              at: visit.date,
              text: `${nameOf(current, current.currentUserId)} registrerade ett besök på ${
                place?.name ?? "ett ställe"
              }`,
              target: {
                kind: "visit",
                placeId: visit.placeId,
                visitId: visit.id,
              },
            },
          );
        });
        return visit;
      },

      updateVisit: async (visitId, input) => {
        if (mode === "live") {
          await runLive((groupId) => liveUpdateVisit(groupId, visitId, input));
          return;
        }

        assertDemoWritable(state, demoReadOnly);
        const target = state.visits.find((item) => item.id === visitId);
        if (!target) throw new Error("Besöket finns inte.");
        if (target.createdBy !== state.currentUserId) {
          throw new Error("Bara den som registrerade besöket kan redigera det.");
        }
        if (!input.participantIds.includes(state.currentUserId)) {
          throw new Error("Den som registrerade besöket måste vara deltagare.");
        }

        const editableParticipantIds = new Set([
          ...state.members.map((member) => member.id),
          ...(target.participants ?? [])
            .filter((participant) => participant.status === "left")
            .map((participant) => participant.id),
        ]);
        if (input.participantIds.some((id) => !editableParticipantIds.has(id))) {
          throw new Error("Deltagarlistan innehåller en person som inte hör till gruppen.");
        }

        const oldScored = visitHasScore(target);
        const newScored = visitMealHasScore(input.meal);
        const ownReviewInput = input.ownReview ?? null;
        const ownReview = ownReviewInput
          ? (target.visibleReviews ?? []).find(
              (review) => review.id === ownReviewInput.id && review.userId === state.currentUserId,
            )
          : undefined;

        if (ownReviewInput && !ownReview) {
          throw new Error("Ditt omdöme hittades inte.");
        }
        if (ownReviewInput && oldScored !== newScored) {
          throw new Error(
            "Spara först ändringen av tillfälle. Omdömet bevaras historiskt när besöket byter mellan mat och Ett glas.",
          );
        }
        if (ownReviewInput && ownReview) {
          if (!newScored && !ownReviewInput.comment?.trim()) {
            throw new Error("Kommentaren kan inte vara tom.");
          }
          if (
            newScored &&
            ownReview.reviewModel &&
            reviewModelUsesDetailedRatings(
              effectiveReviewModel(ownReview.reviewModel, input.isTakeaway),
            ) &&
            !reviewRatingsComplete(effectiveReviewModel(ownReview.reviewModel, input.isTakeaway), {
              taste: ownReviewInput.taste ?? 0,
              value: ownReviewInput.value ?? 0,
              service: ownReviewInput.service ?? 0,
              atmosphere: ownReviewInput.atmosphere ?? 0,
            })
          ) {
            throw new Error("Sätt alla relevanta betyg.");
          }
          if (
            newScored &&
            !ownReview.reviewModel &&
            ownReview.overall != null &&
            (ownReviewInput.overall == null ||
              ownReviewInput.overall < 1 ||
              ownReviewInput.overall > 5)
          ) {
            throw new Error("Helhetsbetyget måste vara 1–5.");
          }
        }

        setState((current) => {
          const currentVisit = current.visits.find((item) => item.id === visitId);
          if (!currentVisit) throw new Error("Besöket finns inte.");

          const currentEditableParticipantIds = new Set([
            ...current.members.map((member) => member.id),
            ...(currentVisit.participants ?? [])
              .filter((participant) => participant.status === "left")
              .map((participant) => participant.id),
          ]);
          const preservedParticipantIds = currentVisit.participantIds.filter(
            (id) => !currentEditableParticipantIds.has(id),
          );
          const participantIds = [
            ...new Set([...preservedParticipantIds, ...input.participantIds]),
          ];

          const visibleReviews = (currentVisit.visibleReviews ?? []).map((review) => {
            let nextReview: VisibleReview = { ...review };

            if (
              ownReviewInput &&
              review.id === ownReviewInput.id &&
              review.userId === current.currentUserId
            ) {
              if (review.reviewModel === "food_v0_overall") {
                nextReview = {
                  ...nextReview,
                  comment: ownReviewInput.comment,
                };
              } else {
                const derivedOverall = review.reviewModel
                  ? deriveReviewOverall(review.reviewModel, {
                      taste: ownReviewInput.taste ?? 0,
                      value: ownReviewInput.value ?? 0,
                      service: ownReviewInput.service ?? 0,
                      atmosphere: ownReviewInput.atmosphere ?? 0,
                    })
                  : null;

                nextReview = {
                  ...nextReview,
                  overall: newScored
                    ? (derivedOverall ?? ownReviewInput.overall ?? review.overall)
                    : review.overall,
                  taste: newScored ? ownReviewInput.taste : review.taste,
                  value: newScored ? ownReviewInput.value : review.value,
                  service: newScored ? ownReviewInput.service : review.service,
                  atmosphere:
                    newScored && review.reviewModel ? ownReviewInput.atmosphere : review.atmosphere,
                  comment: ownReviewInput.comment,
                  ratingVisible: nextReview.ratingVisible,
                };
              }
            }
            return nextReview;
          });

          const memberParticipants = current.members
            .filter((member) => input.participantIds.includes(member.id))
            .map((member) => ({
              id: member.id,
              name: member.name,
              avatar: member.avatar ?? null,
              avatarImage: member.avatarImage ?? null,
              status: "active" as const,
            }));
          const historicalParticipants = (currentVisit.participants ?? []).filter(
            (participant) =>
              participant.status === "left" && input.participantIds.includes(participant.id),
          );
          const preservedParticipants = (currentVisit.participants ?? []).filter(
            (participant) =>
              participant.status !== "guest" && !currentEditableParticipantIds.has(participant.id),
          );
          const guestParticipants = input.guests.map((guest, index) => ({
            id: guest.id ? `guest:${guest.id}` : `guest-demo-${visitId}-${index}`,
            name: guest.name,
            avatar: "👤",
            avatarImage: null,
            status: "guest" as const,
          }));

          const nextVisit = aggregateVisit({
            ...currentVisit,
            date: `${input.visitedOn.slice(0, 10)}T00:00:00.000Z`,
            meal: input.meal,
            isTakeaway: newScored ? input.isTakeaway : false,
            participantIds,
            participants: [
              ...memberParticipants,
              ...historicalParticipants,
              ...preservedParticipants,
              ...guestParticipants,
            ],
            visibleReviews,
          });

          return {
            ...current,
            visits: current.visits.map((item) => (item.id === visitId ? nextVisit : item)),
          };
        });
      },

      saveVisitPhoto: async (visitId, prepared, visitSnapshot, replace) => {
        const visit = visitSnapshot ?? state.visits.find((item) => item.id === visitId);
        if (!visit) throw new Error("Besöket finns inte.");
        const role = state.members.find((member) => member.id === state.currentUserId)?.role;
        if (
          !canAddOrReplaceVisitPhoto(
            visit,
            state.currentUserId,
            role,
            state.group.lifecycleStatus === "archived",
          )
        ) {
          throw new Error("Endast faktiska deltagare kan lägga till eller byta sin bild.");
        }

        if (mode === "live") {
          if (activeGroupIdRef.current !== state.group.id) throw new Error("Du har bytt grupp.");
          const revision = await liveSaveVisitPhoto(state.group.id, visitId, prepared, replace);
          try {
            await onLiveMutationRef.current?.();
          } catch {
            console.warn("Bilden sparades. Ladda om besöket.");
          }
          return revision;
        }
        assertDemoWritable(state, demoReadOnly);
        const url = await blobToDataUrl(prepared.blob);
        const revision = crypto.randomUUID();
        setState((current) =>
          applyPreparedVisitPhotoToDemoState(
            current,
            visitId,
            prepared,
            url,
            undefined,
            replace,
            revision,
          ),
        );
        return revision;
      },

      deleteVisitPhoto: async (visitId, revision) => {
        const visit = state.visits.find((item) => item.id === visitId);
        if (!visit) throw new Error("Besöket finns inte.");
        const targetUploadedBy = getVisitPhotos(visit).find(
          (p) => photoKey(p) === revision,
        )?.uploadedBy;
        if (!targetUploadedBy) throw new Error("Bilden finns inte längre.");
        const role = state.members.find((member) => member.id === state.currentUserId)?.role;
        if (
          !canDeleteVisitPhoto(
            visit,
            targetUploadedBy,
            state.currentUserId,
            role,
            state.group.lifecycleStatus === "archived",
          )
        ) {
          throw new Error("Du saknar behörighet att ta bort den här bilden.");
        }
        if (mode === "live") {
          if (activeGroupIdRef.current !== state.group.id) throw new Error("Du har bytt grupp.");
          await runLive((groupId) => liveDeleteVisitPhoto(groupId, visitId, revision));
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        setState((current) => {
          const currentVisit = current.visits.find((item) => item.id === visitId);
          if (!currentVisit) throw new Error("Besöket finns inte.");
          const currentRole = current.members.find(
            (member) => member.id === current.currentUserId,
          )?.role;
          if (
            !canDeleteVisitPhoto(
              currentVisit,
              targetUploadedBy,
              current.currentUserId,
              currentRole,
              current.group.lifecycleStatus === "archived",
            )
          ) {
            throw new Error("Du saknar behörighet att ta bort den här bilden.");
          }
          const photos = getVisitPhotos(currentVisit).filter(
            (photo) => photoKey(photo) !== revision,
          );
          const photo = representativeVisitPhoto({ photos, photo: null });
          return {
            ...current,
            visits: current.visits.map((item) =>
              item.id === visitId ? { ...item, photos, photo } : item,
            ),
          };
        });
      },

      deleteVisit: async (visitId) => {
        const visit = state.visits.find((item) => item.id === visitId);
        if (!visit) throw new Error("Besöket finns inte.");
        const role = state.members.find((member) => member.id === state.currentUserId)?.role;
        if (
          !canDeleteOriginalVisit(
            visit,
            state.currentUserId,
            role,
            state.group.lifecycleStatus === "archived",
          )
        ) {
          throw new Error("Du saknar behörighet att radera det här besöket.");
        }

        if (mode === "live") {
          await runLive((groupId) => liveDeleteOriginalVisit(groupId, visitId));
          return;
        }

        assertDemoWritable(state, demoReadOnly);
        setState((current) => ({
          ...current,
          visits: current.visits.filter((item) => item.id !== visitId),
          activity: current.activity.filter(
            (item) =>
              item.visitId !== visitId &&
              !(item.target?.kind === "visit" && item.target.visitId === visitId),
          ),
        }));
      },

      setNext: async (placeId) => {
        if (mode === "live") {
          await runLive((groupId) => liveSetNextPlace(groupId, placeId));
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        if (
          placeId &&
          state.places.find((place) => place.id === placeId)?.collectionStatus === "archived"
        ) {
          throw new Error("Lägg tillbaka matstället innan det väljs som nästa ställe.");
        }
        setState((current) => {
          if (!placeId) return { ...current, nextPlaceId: null };
          const place = current.places.find((item) => item.id === placeId);
          return pushActivity(
            { ...current, nextPlaceId: placeId },
            {
              id: `a-${Date.now()}`,
              kind: "next-picked",
              memberId: current.currentUserId,
              placeId,
              at: new Date().toISOString(),
              text: `${nameOf(current, current.currentUserId)} valde ${
                place?.name ?? "ett ställe"
              } som nästa ställe`,
              target: { kind: "place", placeId },
            },
          );
        });
      },

      archiveGroup: async () => {
        if (mode === "live") {
          await runLive((groupId) => liveArchiveGroup(groupId));
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        setState((current) => ({
          ...current,
          group: {
            ...current.group,
            lifecycleStatus: "archived",
            archivedAt: new Date().toISOString(),
            archivedBy: current.currentUserId,
          },
          nextPlaceId: null,
        }));
      },

      reactivateGroup: async () => {
        if (mode === "live") {
          await runLive((groupId) => liveReactivateGroup(groupId));
          return;
        }
        if (demoReadOnly) throw new Error("Den här demon kan bara läsas.");
        setState((current) => ({
          ...current,
          group: {
            ...current.group,
            lifecycleStatus: "active",
            archivedAt: null,
            archivedBy: null,
          },
        }));
      },

      archivePlace: async (placeId) => {
        if (mode === "live") {
          await runLive((groupId) => liveArchiveGroupPlace(groupId, placeId));
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        setState((current) => ({
          ...current,
          places: current.places.map((place) =>
            place.id === placeId
              ? {
                  ...place,
                  collectionStatus: "archived",
                  archivedAt: new Date().toISOString(),
                  archivedBy: current.currentUserId,
                }
              : place,
          ),
          nextPlaceId: current.nextPlaceId === placeId ? null : current.nextPlaceId,
        }));
      },

      restorePlace: async (placeId) => {
        if (mode === "live") {
          await runLive((groupId) => liveRestoreGroupPlace(groupId, placeId));
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        setState((current) => ({
          ...current,
          places: current.places.map((place) =>
            place.id === placeId
              ? {
                  ...place,
                  collectionStatus: "active",
                  archivedAt: null,
                  archivedBy: null,
                }
              : place,
          ),
        }));
      },

      setPlaceClosed: async (placeId, closed) => {
        if (mode === "live") {
          await runLive((groupId) => liveSetGroupPlaceClosed(groupId, placeId, closed));
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        setState((current) => ({
          ...current,
          places: current.places.map((place) =>
            place.id === placeId ? { ...place, permanentlyClosed: closed } : place,
          ),
        }));
      },

      updatePlaceMetadata: async (placeId, input) => {
        const existingPlace = state.places.find((place) => place.id === placeId);
        const normalizedInput: GroupPlaceMetadataInput = {
          ...input,
          cuisinesOverride:
            input.cuisinesOverride == null ? null : normalizeFoodTags(input.cuisinesOverride),
          symbolOverride:
            input.symbolOverride === undefined
              ? (existingPlace?.symbolOverride ?? null)
              : input.symbolOverride?.trim() || null,
          occasions: normalizeOccasionClassification(input.occasions),
        };
        if (mode === "live") {
          await runLive((groupId) =>
            liveUpdateGroupPlaceMetadata(groupId, placeId, normalizedInput),
          );
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        setState((current) => ({
          ...current,
          places: current.places.map((place) => {
            if (place.id !== placeId) return place;
            const canonicalCategory = place.canonicalCategory ?? place.category;
            const canonicalCuisines = normalizeFoodTags(place.canonicalCuisines ?? place.cuisines);
            return {
              ...place,
              canonicalCategory,
              categoryOverride: normalizedInput.categoryOverride,
              category: normalizedInput.categoryOverride ?? canonicalCategory,
              canonicalCuisines,
              cuisinesOverride: normalizedInput.cuisinesOverride,
              cuisines: normalizedInput.cuisinesOverride ?? canonicalCuisines,
              symbolOverride: normalizedInput.symbolOverride,
              occasions: normalizedInput.occasions,
              notes: normalizedInput.notes ?? undefined,
            };
          }),
        }));
      },

      setPlaceOccasionsIfMissing: async (placeId, occasions) => {
        const normalized = normalizeOccasionClassification(occasions);
        if (normalized.length === 0) throw new Error("Välj en eller två typer av upplevelse.");
        if (mode === "live") {
          return runLive((groupId) =>
            liveSetGroupPlaceOccasionsIfMissing(groupId, placeId, normalized),
          );
        }
        assertDemoWritable(state, demoReadOnly);
        const existingPlace = state.places.find((place) => place.id === placeId);
        if (!existingPlace || existingPlace.collectionStatus === "archived") {
          throw new Error("Matstället finns inte i gruppens aktiva lista.");
        }
        const current = normalizeOccasionClassification(existingPlace.occasions ?? []);
        if (current.length > 0) return current;
        // Samma regel som servern: den som väljer först gäller.
        setState((currentState) => ({
          ...currentState,
          places: currentState.places.map((place) =>
            place.id === placeId &&
            normalizeOccasionClassification(place.occasions ?? []).length === 0
              ? { ...place, occasions: normalized }
              : place,
          ),
        }));
        return normalized;
      },

      updateOwnReview: async (reviewId, input) => {
        if (mode === "live") {
          await runLive((groupId) => liveUpdateOwnReview(groupId, reviewId, input));
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        const target = state.visits
          .flatMap((visit) => (visit.visibleReviews ?? []).map((review) => ({ visit, review })))
          .find(({ review }) => review.id === reviewId && review.userId === state.currentUserId);
        if (!target) throw new Error("Ditt omdöme hittades inte.");

        if (target.review.reviewModel === "food_v0_overall") {
          if (
            input.overall == null ||
            !Number.isInteger(input.overall) ||
            input.overall < 1 ||
            input.overall > 5
          ) {
            throw new Error("Helhetsbetyg måste vara 1–5.");
          }
          if (
            input.taste != null ||
            input.value != null ||
            input.service != null ||
            input.atmosphere != null
          ) {
            throw new Error("Det äldre helhetsbetyget saknar detaljbetyg.");
          }
        } else if (
          target.review.reviewModel &&
          reviewModelUsesDetailedRatings(
            effectiveReviewModel(target.review.reviewModel, target.visit.isTakeaway === true),
          )
        ) {
          if (
            !reviewRatingsComplete(
              effectiveReviewModel(target.review.reviewModel, target.visit.isTakeaway === true),
              {
                taste: input.taste ?? 0,
                value: input.value ?? 0,
                service: input.service ?? 0,
                atmosphere: input.atmosphere ?? 0,
              },
            )
          ) {
            throw new Error("Sätt alla relevanta betyg.");
          }
        }

        setState((current) => ({
          ...current,
          visits: current.visits.map((visit) => {
            const scored = visitHasScore(visit);
            const reviews = (visit.visibleReviews ?? []).map((review) => {
              if (review.id !== reviewId || review.userId !== current.currentUserId) return review;
              if (!scored || (review.overall == null && !review.reviewModel)) {
                return {
                  ...review,
                  comment: input.comment ?? null,
                };
              }
              if (review.reviewModel === "food_v0_overall") {
                return {
                  ...review,
                  overall: input.overall,
                  taste: null,
                  value: null,
                  service: null,
                  atmosphere: null,
                  comment: input.comment ?? null,
                };
              }
              const derivedOverall = review.reviewModel
                ? deriveReviewOverall(review.reviewModel, {
                    taste: input.taste ?? 0,
                    value: input.value ?? 0,
                    service: input.service ?? 0,
                    atmosphere: input.atmosphere ?? 0,
                  })
                : null;
              return {
                ...review,
                overall: derivedOverall ?? input.overall,
                taste: input.taste ?? null,
                value: input.value ?? null,
                service: input.service ?? null,
                atmosphere: review.reviewModel ? (input.atmosphere ?? null) : null,
                comment: input.comment ?? null,
                ratingVisible: review.ratingVisible,
              };
            });
            return aggregateVisit({ ...visit, visibleReviews: reviews });
          }),
        }));
      },

      upgradeOwnReviewModel: async (reviewId, input) => {
        if (mode === "live") {
          await runLive((groupId) => liveUpgradeOwnReviewModel(groupId, reviewId, input));
          return;
        }
        assertDemoWritable(state, demoReadOnly);
        const target = state.visits
          .flatMap((visit) => (visit.visibleReviews ?? []).map((review) => ({ visit, review })))
          .find(({ review }) => review.id === reviewId && review.userId === state.currentUserId);
        if (!target) throw new Error("Ditt omdöme hittades inte.");
        const place = state.places.find((item) => item.id === target.visit.placeId);
        const targetModel = place
          ? reviewModelForContext({
              isTakeaway: target.visit.isTakeaway === true,
              occasions: place.occasions,
            })
          : null;
        if (!canUpgradeReviewModelWithAtmosphere(target.review.reviewModel, targetModel)) {
          throw new Error("Atmosfär ingår inte i den aktuella betygsmodellen.");
        }
        if (!reviewRatingsComplete(targetModel, input)) {
          throw new Error("Sätt alla relevanta betyg.");
        }

        setState((current) => ({
          ...current,
          visits: current.visits.map((visit) => {
            const reviews = (visit.visibleReviews ?? []).map((review) => {
              if (review.id !== reviewId || review.userId !== current.currentUserId) return review;
              return {
                ...review,
                reviewModel: targetModel,
                overall: deriveReviewOverall(targetModel, input) ?? review.overall,
                taste: input.taste,
                value: input.value,
                service: input.service,
                atmosphere: input.atmosphere,
                comment: input.comment,
              };
            });
            return aggregateVisit({ ...visit, visibleReviews: reviews });
          }),
        }));
      },

      resetDemo: () => {
        if (mode !== "demo") {
          toast.info("Demo-återställning fungerar bara i demo-läget.");
          return;
        }
        try {
          demoStorage(demoPersistence)?.removeItem(demoStorageKey);
        } catch {
          /* ignore */
        }
        setState(baseDemoState);
      },

      getPlace: (id) => state.places.find((place) => place.id === id),
      memberById: (id) => state.members.find((member) => member.id === id),
      visitsFor: (placeId) =>
        state.visits
          .filter((visit) => visit.placeId === placeId)
          .sort((a, b) => (a.date < b.date ? 1 : -1)),
      avgRating: (placeId) => {
        const { overall, count } = placeOverallRating(
          state.visits.filter((visit) => visit.placeId === placeId),
        );
        return { overall, count };
      },
      isFavorite: (placeId) =>
        state.favorites.some(
          (favorite) => favorite.memberId === state.currentUserId && favorite.placeId === placeId,
        ),
      hasVisited: (placeId, memberId) => {
        const userId = memberId ?? state.currentUserId;
        return state.visits.some(
          (visit) => visit.placeId === placeId && visit.participantIds.includes(userId),
        );
      },
      statusOf: (placeId) => {
        const memberIds = state.members.map((member) => member.id);
        const visited = memberIds.filter((memberId) =>
          state.visits.some(
            (visit) => visit.placeId === placeId && visit.participantIds.includes(memberId),
          ),
        );
        if (visited.length === 0) return "nytt-for-gruppen";
        if (visited.length === memberIds.length) return "alla-provat";
        if (!visited.includes(state.currentUserId)) return "nytt-for-mig";
        return "delvis";
      },
      visitedCounts: (placeId) => {
        const memberIds = state.members.map((member) => member.id);
        const visited = memberIds.filter((memberId) =>
          state.visits.some(
            (visit) => visit.placeId === placeId && visit.participantIds.includes(memberId),
          ),
        );
        return { visited: visited.length, total: memberIds.length };
      },
      proposerOfNext: () => {
        if (!state.nextPlaceId) return undefined;
        return state.activity.find(
          (item) => item.kind === "next-picked" && item.placeId === state.nextPlaceId,
        )?.memberId;
      },
      categoryCounts: () => {
        const counts: Record<PlaceCategory, number> = {
          restaurang: 0,
          café: 0,
          bageri: 0,
          snabbmat: 0,
          pub: 0,
          matvagn: 0,
        };
        state.places
          .filter((place) => place.collectionStatus !== "archived")
          .forEach((place) => (counts[place.category] += 1));
        return counts;
      },
      occasionCounts: () => {
        const counts: Record<Occasion, number> = {
          snabbt: 0,
          avslappnat: 0,
          middag: 0,
        };
        state.places
          .filter((place) => place.collectionStatus !== "archived")
          .forEach((place) => place.occasions.forEach((occasion) => (counts[occasion] += 1)));
        return counts;
      },
    };
  }, [
    state,
    mode,
    demoReadOnly,
    submitting,
    runLive,
    demoPersistence,
    demoStorageKey,
    baseDemoState,
  ]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useOptionalStore() {
  return React.useContext(StoreContext);
}

export function useStore() {
  const context = useOptionalStore();
  if (!context) throw new Error("useStore måste användas inuti <StoreProvider>");
  return context;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function formatDate(iso: string, now = new Date()) {
  // Ett besöksdatum är en kalenderdag: jämför med dagens datum, inte med tiden
  // sedan midnatt UTC. Tidsstämplar behåller den förflutna tiden.
  const dateOnly = DATE_ONLY.test(iso);
  const date = new Date(dateOnly ? `${iso}T00:00:00Z` : iso);
  const days = dateOnly
    ? (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - date.getTime()) / 86_400_000
    : Math.round((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (days <= 0) return "idag";
  if (days === 1) return "igår";
  if (days < 7) return `${days} dgr sedan`;
  if (days < 30) return `${Math.floor(days / 7)} v sedan`;
  return date.toLocaleDateString("sv-SE", {
    ...(dateOnly ? { timeZone: "UTC" } : {}),
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function googleMapsUrl(place: Place) {
  const query = encodeURIComponent(`${place.name} ${place.address} ${place.city}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}
