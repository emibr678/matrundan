import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { flowLayerHistorySettled } from "@/components/ui/flow-layer-history";
import {
  listPlaceShareTargets,
  shareVisitToGroup,
  type PlaceShareTarget,
} from "@/lib/matrundan/live-sharing";
import { NEXT_STOP_COMPLETED_EVENT } from "@/lib/matrundan/next-stop-v2";
import {
  EMPTY_REVIEW_RATINGS,
  deriveReviewOverall,
  filledReviewRatings,
  reviewModelForContext,
  reviewModelIncludesAtmosphere,
  reviewRatingsComplete,
  type ReviewRatingKey,
  type ReviewRatings,
} from "@/lib/matrundan/review-model";
import { useSession } from "@/lib/matrundan/session";
import { inheritedShareExperience } from "@/lib/matrundan/occasions";
import { useStore } from "@/lib/matrundan/store";
import type { Occasion, VisitParticipant } from "@/lib/matrundan/types";
import { VISIT_MEALS, visitMealHasScore } from "@/lib/matrundan/visit-context";
import {
  findLocalRegistrationVisitDuplicate,
  findRegistrationVisitDuplicate,
  type StrongVisitDuplicateCandidate,
} from "@/lib/matrundan/visit-duplicates";
import { guestNameError, normalizeGuestName } from "@/lib/matrundan/visit-guests";
import {
  joinSwedishList,
  localIsoDate,
  stepAfterGuide,
  stepAfterVisit,
  visitNeedsOccasionClassification,
  type VisitRegistrationStep,
} from "@/lib/matrundan/visit-registration-flow";

import { useOccasionClassification } from "./useOccasionClassification";
import { usePhotoDraft, reportPhotoErrors, saveDraft } from "./usePhotoDraft";
import { useReviewContextGate } from "./useReviewContextGate";
import { useVisitShareBatch } from "./useVisitShareBatch";

export type VisitMealChoice = (typeof VISIT_MEALS)[number];

export interface DraftGuest {
  id: string;
  name: string;
}

export interface VisitRegistrationReceipt {
  visitId: string;
  placeName: string;
  date: string;
  meal: VisitMealChoice;
  isTakeaway: boolean;
  scored: boolean;
  participantNames: string[];
  otherMemberNames: string[];
  overall: number | null;
  comment: string;
  photoCount: number;
  classifiedNow: Occasion[] | null;
  /** Gruppen besöket registrerades i; nämns först när besöket finns i fler grupper. */
  groupName: string;
  sharedGroupNames: string[];
  /** Grupper som inte fick besöket; kvittot erbjuder ett nytt försök. */
  shareFailure: {
    groups: Array<{ groupId: string; name: string }>;
    retry: SharePayload;
  } | null;
}

export interface SharePayload {
  visitId: string;
  groupId: string;
  initialSelection?: {
    groupIds: string[];
    shareComment: boolean;
    sharePhoto: boolean;
    photoRevisions?: string[];
  };
}

/**
 * Tillstånd, härledd modell, validering och sparordning för Registrera besök
 * (Issue #577): dubblettkontroll, sparande och bilder. Fler grupper väljs på
 * kvittot efter sparandet (Issue #597), och därefter kommer gästkopplingen.
 * Stegen själva renderas av VisitDialog.
 */
export function useVisitRegistrationDraft({
  open,
  onOpenChange,
  placeId,
  completeNextStopOnSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placeId: string | null;
  completeNextStopOnSave: boolean;
}) {
  const navigate = useNavigate();
  const { addVisit, saveVisitPhoto, state, getPlace, submitting, mode } = useStore();
  const { activeGroupId } = useSession();
  const shareBatch = useVisitShareBatch();
  const shareContext = JSON.stringify([mode, activeGroupId, placeId]);
  const [shareTargetsContext, setShareTargetsContext] = React.useState<string | null>(null);
  const [shareTargets, setShareTargets] = React.useState<PlaceShareTarget[]>([]);
  const [shareTargetsLoading, setShareTargetsLoading] = React.useState(false);
  const [shareTargetsError, setShareTargetsError] = React.useState<string | null>(null);
  const shareableGroups = React.useMemo(
    () =>
      open && shareTargetsContext === shareContext
        ? shareTargets.filter((group) => group.groupId !== activeGroupId)
        : [],
    [open, shareTargets, shareTargetsContext, shareContext, activeGroupId],
  );
  const showShareSection =
    mode === "live" && state.group.lifecycleStatus !== "archived" && !!activeGroupId;

  const [step, setStep] = React.useState<VisitRegistrationStep>("visit");
  const [busy, setBusy] = React.useState(false);
  // null följer det synliga förslaget; false är ett bestående nej.
  const savingRegistration = React.useRef(false);
  const [duplicateBusy, setDuplicateBusy] = React.useState(false);
  const [duplicateCandidate, setDuplicateCandidate] =
    React.useState<StrongVisitDuplicateCandidate | null>(null);
  const [sharePayload, setSharePayload] = React.useState<SharePayload | null>(null);
  const [guestLinkPayload, setGuestLinkPayload] = React.useState<{
    visitId: string;
    sourceGroupId: string;
  } | null>(null);
  const [pendingGuestLink, setPendingGuestLink] = React.useState<{
    visitId: string;
    sourceGroupId: string;
  } | null>(null);
  const [receipt, setReceipt] = React.useState<VisitRegistrationReceipt | null>(null);
  // Kvittots val av fler grupper (Issue #597).
  const [savedPhotoRevisions, setSavedPhotoRevisions] = React.useState<string[]>([]);
  const [receiptSharing, setReceiptSharing] = React.useState(false);
  const [receiptShareDone, setReceiptShareDone] = React.useState(false);
  const [receiptAddedNames, setReceiptAddedNames] = React.useState<string[]>([]);

  const draft = usePhotoDraft(state.group.id + state.currentUserId + String(open) + placeId);
  const photoCount = draft.changes.length;
  const classification = useOccasionClassification(placeId ?? undefined);
  const isBusy = draft.preparing || busy || duplicateBusy || submitting || classification.saving;
  const place = placeId ? getPlace(placeId) : undefined;

  const [meal, setMealState] = React.useState<VisitMealChoice>("middag");
  const [isTakeaway, setIsTakeaway] = React.useState(false);
  const [date, setDate] = React.useState<string>(() => localIsoDate());
  const [participants, setParticipants] = React.useState<string[]>([state.currentUserId]);
  const [guests, setGuests] = React.useState<DraftGuest[]>([]);
  const [guestInputOpen, setGuestInputOpen] = React.useState(false);
  const [guestName, setGuestName] = React.useState("");
  const [ratings, setRatings] = React.useState<ReviewRatings>(EMPTY_REVIEW_RATINGS);
  const [comment, setComment] = React.useState("");

  const [shareGroupIds, setShareGroupIds] = React.useState<string[]>([]);
  const [sharePhoto, setSharePhoto] = React.useState(false);
  const [shareComment, setShareComment] = React.useState(false);
  const scoredVisit = visitMealHasScore(meal);
  const reviewGuidance = useReviewContextGate({ open, eligible: scoredVisit });

  const currentUserParticipates = participants.includes(state.currentUserId);
  const canShare = showShareSection && currentUserParticipates && shareableGroups.length > 0;
  const hasComment = currentUserParticipates && comment.trim().length > 0;

  const resetClassification = classification.reset;
  React.useEffect(() => {
    if (!open) {
      setStep("visit");
      setMealState("middag");
      setIsTakeaway(false);
      setDate(localIsoDate());
      setParticipants([state.currentUserId]);
      setGuests([]);
      setGuestInputOpen(false);
      setGuestName("");
      setRatings(EMPTY_REVIEW_RATINGS);
      setComment("");
      resetClassification();

      setSharePhoto(false);
      setShareComment(false);
      setShareTargets([]);
      setShareTargetsContext(null);
      setShareTargetsError(null);
      setShareGroupIds([]);
      setSavedPhotoRevisions([]);
      setReceiptSharing(false);
      setReceiptShareDone(false);
      setReceiptAddedNames([]);
      setDuplicateCandidate(null);
      setDuplicateBusy(false);
      setReceipt(null);
    }
  }, [open, state.currentUserId, resetClassification]);

  React.useEffect(() => {
    if (open) {
      setParticipants((current) =>
        current.includes(state.currentUserId) ? current : [state.currentUserId, ...current],
      );
    }
  }, [open, state.currentUserId]);

  React.useEffect(() => {
    // Ett nytt registreringssammanhang börjar alltid utan extra grupper valda.
    setShareTargetsContext(null);
    setShareTargets([]);
    setShareGroupIds([]);
    if (!open || mode !== "live" || !placeId) return;
    let cancelled = false;
    setShareTargetsLoading(true);
    setShareTargetsError(null);
    listPlaceShareTargets(placeId)
      .then((targets) => {
        if (cancelled) return;
        setShareTargets(targets);
        setShareTargetsContext(shareContext);
      })
      .catch(() => {
        if (cancelled) return;
        setShareTargets([]);
        setShareGroupIds([]);
        setShareTargetsError("Dina andra grupper kunde inte hämtas just nu.");
      })
      .finally(() => {
        if (!cancelled) setShareTargetsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shareContext, open, mode, placeId]);

  const placeOccasions = classification.saved ?? place?.occasions ?? [];
  const needsClassification = visitNeedsOccasionClassification({
    meal,
    isTakeaway,
    placeOccasionCount: placeOccasions.length,
  });

  // Förklaringssteget väntar medan läget laddas och går vidare av sig självt
  // när förklaringen redan är kvitterad.
  const guideState = reviewGuidance.state;
  React.useEffect(() => {
    if (step === "guide" && guideState === "ready") {
      setStep(stepAfterGuide({ needsClassification }));
    }
  }, [step, guideState, needsClassification]);

  const reviewModel = scoredVisit
    ? reviewModelForContext({ isTakeaway, occasions: placeOccasions })
    : null;
  const reviewComplete = reviewRatingsComplete(reviewModel, ratings);
  const derivedOverall = deriveReviewOverall(reviewModel, ratings) ?? 0;
  const filledRatings = filledReviewRatings(reviewModel, ratings);
  const partialRating = scoredVisit && filledRatings > 0 && !reviewComplete;

  // Typ av upplevelse följer med till valda grupper som saknar typ (#577).
  const inheritedExperience = inheritedShareExperience(placeOccasions);

  const dirty =
    step === "receipt"
      ? false
      : meal !== "middag" ||
        isTakeaway ||
        date !== localIsoDate() ||
        participants.some((id) => id !== state.currentUserId) ||
        guests.length > 0 ||
        guestName.trim().length > 0 ||
        filledRatings > 0 ||
        comment.trim().length > 0 ||
        photoCount > 0 ||
        classification.selected.length > 0 ||
        classification.saved != null;

  function setMeal(next: VisitMealChoice) {
    setMealState(next);
    if (!visitMealHasScore(next)) setIsTakeaway(false);
  }

  function rate(key: ReviewRatingKey, value: number) {
    setRatings((current) => ({ ...current, [key]: value }));
  }

  function clearRatings() {
    setRatings(EMPTY_REVIEW_RATINGS);
  }

  function toggleParticipant(id: string) {
    if (id === state.currentUserId) return;
    setParticipants((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  function toggleShareGroup(id: string) {
    setShareGroupIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  function closeGuestInput() {
    setGuestInputOpen(false);
    setGuestName("");
  }

  function addGuest() {
    const name = normalizeGuestName(guestName);
    const problem = guestNameError(name, guests.length);
    if (problem) {
      toast.error(problem);
      return;
    }
    setGuests((current) => [...current, { id: `guest-${Date.now()}-${current.length}`, name }]);
    closeGuestInput();
  }

  function removeGuest(id: string) {
    setGuests((current) => current.filter((guest) => guest.id !== id));
  }

  function continueFromVisit() {
    if (!currentUserParticipates) {
      toast.error("Den som registrerar besöket måste vara deltagare.");
      return;
    }
    // Ett skrivet gästnamn följer med även utan tryck på Lägg till.
    if (normalizeGuestName(guestName)) addGuest();
    setStep(stepAfterVisit({ scored: scoredVisit, guideState, needsClassification }));
  }

  function acceptGuide() {
    reviewGuidance.accept();
    setStep(stepAfterGuide({ needsClassification }));
  }

  async function saveClassification() {
    if (classification.saving || classification.selected.length === 0) return;
    try {
      await classification.save();
      setStep("review");
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Typ av upplevelse kunde inte sparas.",
      );
    }
  }

  function goBack() {
    if (step === "review" && needsClassification) setStep("type");
    else setStep("visit");
  }

  function participantSnapshots(): VisitParticipant[] {
    return [
      ...state.members
        .filter((member) => participants.includes(member.id))
        .map((member) => ({
          id: member.id,
          name: member.name,
          avatar: member.avatar ?? null,
          avatarImage: member.avatarImage ?? null,
          status: "active" as const,
        })),
      ...guests.map((guest) => ({
        id: guest.id,
        name: guest.name,
        avatar: "👤",
        avatarImage: null,
        status: "guest" as const,
      })),
    ];
  }

  async function persistNewVisit() {
    if (!place) return;
    const currentPlace = place;
    const hasReview = reviewComplete;
    const created = await addVisit({
      placeId: currentPlace.id,
      date: new Date(date).toISOString(),
      meal,
      isTakeaway: scoredVisit ? isTakeaway : false,
      participantIds: participants,
      participants: participantSnapshots(),
      currentUserParticipationStatus: "participant",
      overall: hasReview ? derivedOverall : 0,
      taste: hasReview ? ratings.taste : undefined,
      value: hasReview ? ratings.value : undefined,
      service: hasReview ? ratings.service : undefined,
      atmosphere:
        hasReview && reviewModelIncludesAtmosphere(reviewModel) ? ratings.atmosphere : undefined,
      comment: comment.trim() || undefined,
      // Typen är redan sparad för stället i klassificeringssteget.
      reviewOccasions: undefined,
      createdBy: state.currentUserId,
      ...(mode === "live" && completeNextStopOnSave ? { completeNextStop: true } : {}),
    });

    if (mode === "demo" && completeNextStopOnSave && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(NEXT_STOP_COMPLETED_EVENT, {
          detail: { placeId: currentPlace.id },
        }),
      );
    }

    const outcome = created?.id
      ? await saveDraft(draft, created, saveVisitPhoto)
      : { saved: [], failures: [] };
    // Fler grupper väljs på kvittot. Där följer bara bilder som faktiskt sparades.
    setSavedPhotoRevisions(outcome.saved);
    setSharePhoto(outcome.saved.length > 0);
    setShareComment(hasComment);
    setShareGroupIds([]);
    setReceiptShareDone(false);
    setReceiptAddedNames([]);
    setPendingGuestLink(null);

    const memberNames = new Map(state.members.map((member) => [member.id, member.name]));
    setReceipt({
      visitId: created?.id ?? "",
      placeName: currentPlace.name,
      date,
      meal,
      isTakeaway: scoredVisit ? isTakeaway : false,
      scored: scoredVisit,
      participantNames: [
        ...participants
          .filter((id) => memberNames.has(id))
          .map((id) => (id === state.currentUserId ? "du" : memberNames.get(id)!)),
        ...guests.map((guest) => guest.name),
      ],
      otherMemberNames: participants
        .filter((id) => id !== state.currentUserId && memberNames.has(id))
        .map((id) => memberNames.get(id)!),
      overall: scoredVisit && hasReview ? derivedOverall : null,
      comment: comment.trim(),
      photoCount: outcome.saved.length,
      classifiedNow: classification.saved,
      groupName: state.group.name,
      sharedGroupNames: [],
      shareFailure: null,
    });
    setStep("receipt");

    reportPhotoErrors(outcome, "Besöket är sparat.");
  }

  function validateVisitDraft(): boolean {
    if (!currentUserParticipates) {
      toast.error("Den som registrerar besöket måste vara deltagare.");
      return false;
    }
    if (partialRating) {
      toast.error("Sätt alla relevanta betyg.");
      return false;
    }
    return true;
  }

  async function saveRegistration() {
    if (!place || isBusy || savingRegistration.current || !validateVisitDraft()) return;
    savingRegistration.current = true;

    setBusy(true);
    try {
      let duplicate: StrongVisitDuplicateCandidate | null = null;
      if (mode === "live" && activeGroupId) {
        duplicate = await findRegistrationVisitDuplicate(
          activeGroupId,
          place.id,
          date,
          meal,
          scoredVisit ? isTakeaway : false,
        );
      } else if (mode === "demo") {
        duplicate = findLocalRegistrationVisitDuplicate(
          state.visits,
          state.currentUserId,
          place.id,
          date,
          meal,
          scoredVisit ? isTakeaway : false,
        );
      }

      if (duplicate) {
        setDuplicateCandidate(duplicate);
        return;
      }
      await persistNewVisit();
    } catch (error) {
      toast.error((error as Error).message || "Kunde inte spara besöket.");
    } finally {
      savingRegistration.current = false;
      setBusy(false);
    }
  }

  function submit() {
    if (isBusy || !validateVisitDraft()) return;
    void saveRegistration();
  }

  async function registerDifferentVisit() {
    if (isBusy || !validateVisitDraft()) return;
    setDuplicateCandidate(null);
    setBusy(true);
    try {
      await persistNewVisit();
    } catch (error) {
      toast.error((error as Error).message || "Kunde inte spara besöket.");
    } finally {
      setBusy(false);
    }
  }

  async function openExistingVisit() {
    const candidate = duplicateCandidate;
    if (!place || !candidate || duplicateBusy) return;
    if (!candidate.alreadyVisibleInTargetGroup && !activeGroupId) return;

    setDuplicateBusy(true);
    try {
      if (!candidate.alreadyVisibleInTargetGroup && activeGroupId) {
        await shareVisitToGroup(candidate.visitId, activeGroupId, false);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("matrundan:reload"));
        }
      }

      setDuplicateCandidate(null);
      onOpenChange(false);
      await flowLayerHistorySettled();
      void navigate({
        to: "/matstallen/$placeId",
        params: { placeId: place.id },
        search: { visit: candidate.visitId },
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Kunde inte öppna det befintliga besöket.",
      );
    } finally {
      setDuplicateBusy(false);
    }
  }

  function retryFailedShares() {
    if (!receipt?.shareFailure) return;
    const { groups, retry } = receipt.shareFailure;
    setSharePayload({
      ...retry,
      initialSelection: retry.initialSelection && {
        ...retry.initialSelection,
        groupIds: groups.map((group) => group.groupId),
      },
    });
  }

  /**
   * Ett nytt försök från kvittot lyckades: kvittot visar grupperna. Mål som
   * fortfarande saknar besöket ligger kvar i felet.
   */
  function recordReceiptShares(shared: Array<{ groupId: string; name: string }>) {
    if (shared.length > 0 && guests.length > 0 && receipt?.visitId && activeGroupId) {
      setPendingGuestLink({ visitId: receipt.visitId, sourceGroupId: activeGroupId });
    }
    setReceiptAddedNames((current) => [
      ...new Set([...current, ...shared.map((group) => group.name)]),
    ]);
    setReceipt((current) => {
      if (!current) return current;
      const missing = (current.shareFailure?.groups ?? []).filter(
        (group) => !shared.some((item) => item.groupId === group.groupId),
      );
      return {
        ...current,
        shareFailure:
          current.shareFailure && missing.length > 0
            ? { ...current.shareFailure, groups: missing }
            : null,
        sharedGroupNames: [
          ...new Set([...current.sharedGroupNames, ...shared.map((group) => group.name)]),
        ],
      };
    });
  }

  /**
   * Kvittots Lägg till (Issue #597): lägger det sparade besöket i de valda
   * grupperna med vald kommentar och sparade bilder. Lyckas allt stängs flödet
   * med en bekräftelse; annars stannar kvittot med Försök igen för det som
   * återstår.
   */
  async function shareFromReceipt() {
    const visitId = receipt?.visitId;
    if (!visitId || !activeGroupId || !canShare || receiptSharing) return;
    const targets = shareableGroups.filter((group) => shareGroupIds.includes(group.groupId));
    if (targets.length === 0) return;
    const includeComment = hasComment && shareComment;
    const photoRevisions = sharePhoto ? savedPhotoRevisions : [];

    setReceiptSharing(true);
    try {
      const results = await shareBatch.run(
        targets.map((group) => ({
          visitId,
          groupId: group.groupId,
          label: group.name,
          shareComment: includeComment,
          sharePhoto: photoRevisions.length > 0,
          photoRevisions,
          confirmedExperience: group.hasExperienceClassification ? undefined : inheritedExperience,
        })),
      );
      const remaining = results.filter(
        (result) => result.status === "failed" || result.status === "pending",
      );
      const shared = results
        .filter((result) => result.status === "success")
        .map((result) => ({ groupId: result.job.groupId, name: result.job.label }));
      if (shared.length > 0 && typeof window !== "undefined") {
        window.dispatchEvent(new Event("matrundan:reload"));
      }
      if (remaining.length === 0) {
        // Allt gick: Lägg till avslutar flödet, så att Klar inte behövs en gång till.
        if (shared.length > 0) {
          toast.success(
            `Besöket finns nu också i ${joinSwedishList(shared.map((group) => group.name))}.`,
          );
        }
        setPendingGuestLink(null);
        onOpenChange(false);
        if (guests.length > 0 && shared.length > 0) {
          setGuestLinkPayload({ visitId, sourceGroupId: activeGroupId });
        }
        return;
      }
      // Gästkopplingen tar över först när kvittot stängs med Klar.
      if (shared.length > 0 && guests.length > 0) {
        setPendingGuestLink({ visitId, sourceGroupId: activeGroupId });
      }
      setReceipt((current) =>
        current
          ? {
              ...current,
              sharedGroupNames: [
                ...new Set([...current.sharedGroupNames, ...shared.map((group) => group.name)]),
              ],
              shareFailure:
                remaining.length > 0
                  ? {
                      groups: remaining.map((result) => ({
                        groupId: result.job.groupId,
                        name: result.job.label,
                      })),
                      retry: {
                        visitId,
                        groupId: activeGroupId,
                        initialSelection: {
                          groupIds: remaining.map((result) => result.job.groupId),
                          shareComment: includeComment,
                          sharePhoto: photoRevisions.length > 0,
                          photoRevisions,
                        },
                      },
                    }
                  : null,
            }
          : current,
      );
      setReceiptAddedNames(shared.map((group) => group.name));
      setShareGroupIds([]);
      setReceiptShareDone(true);
    } catch (error) {
      toast.error((error as Error).message || "Besöket kunde inte läggas till i fler grupper.");
    } finally {
      setReceiptSharing(false);
    }
  }

  /** Klar i kvittot: stänger flödet och fortsätter till gästkopplingen när den behövs. */
  function finish() {
    const continuation = pendingGuestLink;
    setPendingGuestLink(null);
    onOpenChange(false);
    if (continuation) setGuestLinkPayload(continuation);
  }

  return {
    state,
    mode,
    place,
    step,
    setStep,
    busy: isBusy,
    dirty,
    // Steg 1
    meal,
    setMeal,
    isTakeaway,
    setIsTakeaway,
    date,
    setDate,
    participants,
    toggleParticipant,
    guests,
    removeGuest,
    guestInputOpen,
    setGuestInputOpen,
    guestName,
    setGuestName,
    addGuest,
    closeGuestInput,
    scoredVisit,
    continueFromVisit,
    // Mellansteg
    guideState,
    acceptGuide,
    classification,
    saveClassification,
    goBack,
    // Steg 2
    placeOccasions,
    reviewModel,
    ratings,
    rate,
    clearRatings,
    partialRating,
    comment,
    setComment,
    draft,
    photoCount,
    hasComment,
    // Fler grupper
    showShareSection,
    shareTargetsLoading,
    shareTargetsError,
    canShare,
    shareableGroups,
    shareGroupIds,
    toggleShareGroup,
    sharePhoto,
    setSharePhoto,
    shareComment,
    setShareComment,
    savedPhotoCount: savedPhotoRevisions.length,
    receiptSharing,
    receiptShareDone,
    receiptAddedNames,
    shareFromReceipt,
    // Sparande
    submit,
    saveRegistration,
    duplicateCandidate,
    setDuplicateCandidate,
    duplicateBusy,
    openExistingVisit,
    registerDifferentVisit,
    shareBatch,
    sharePayload,
    setSharePayload,
    guestLinkPayload,
    setGuestLinkPayload,
    receipt,
    retryFailedShares,
    recordReceiptShares,
    finish,
  };
}

export type VisitRegistrationDraft = ReturnType<typeof useVisitRegistrationDraft>;
