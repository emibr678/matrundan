import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FlowLayer } from "@/components/ui/flow-layer";
import { useStore } from "@/lib/matrundan/store";
import { reviewModelIncludesAtmosphere } from "@/lib/matrundan/review-model";
import type { Place, Visit } from "@/lib/matrundan/types";
import { VISIT_MEALS, VISIT_MEAL_LABEL, visitMealHasScore } from "@/lib/matrundan/visit-context";
import { guestNameError, normalizeGuestName } from "@/lib/matrundan/visit-guests";
import { canEditOriginalVisit } from "@/lib/matrundan/visit-permissions";

import { VisitPlaceCard, VisitWhenCard, VisitWhoCard } from "./VisitFlowCards";

interface DraftGuest {
  id: string;
  persistedId: string | null;
  name: string;
}

function persistedGuestId(id: string): string | null {
  if (!id.startsWith("guest:")) return null;
  const value = id.slice("guest:".length);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null;
}

interface VisitDraft {
  date: string;
  meal: Visit["meal"];
  isTakeaway: boolean;
  participants: string[];
  guests: DraftGuest[];
}

/** Jämförbar form av utkastet: ordningen på deltagarna spelar ingen roll. */
function draftKey(draft: VisitDraft): string {
  return JSON.stringify([
    draft.date,
    draft.meal,
    draft.isTakeaway,
    [...draft.participants].sort(),
    draft.guests.map((guest) => [guest.persistedId, guest.name]),
  ]);
}

/** Rätta ett besök i samma steg och skal som när det registrerades (Issue #577). */
export function EditVisitDialog({
  visit,
  place,
  open,
  onOpenChange,
  onSaved,
  returnFocusRef,
}: {
  visit: Visit;
  place: Place;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void | Promise<void>;
  /** Menyvalet som öppnade flödet försvinner; hit går fokus vid stängning. */
  returnFocusRef?: React.RefObject<HTMLElement | null>;
}) {
  const { state, mode, demoReadOnly, submitting, updateVisit } = useStore();
  const groupArchived = state.group.lifecycleStatus === "archived";
  const canEdit = !demoReadOnly && canEditOriginalVisit(visit, state.currentUserId, groupArchived);

  const memberCandidates = React.useMemo(() => {
    const currentIds = new Set(state.members.map((member) => member.id));
    return [
      ...state.members.map((member) => ({
        id: member.id,
        name: member.name,
        avatar: member.avatar ?? "🙂",
        avatarImage: member.avatarImage ?? null,
        left: false,
      })),
      ...(visit.participants ?? [])
        .filter((participant) => participant.status === "left" && !currentIds.has(participant.id))
        .map((participant) => ({
          id: participant.id,
          name: participant.name,
          avatar: participant.avatar ?? "🙂",
          avatarImage: participant.avatarImage ?? null,
          left: true,
        })),
    ];
  }, [state.members, visit.participants]);

  const [draft, setDraft] = React.useState<VisitDraft>({
    date: visit.date.slice(0, 10),
    meal: visit.meal,
    isTakeaway: visit.isTakeaway === true,
    participants: [],
    guests: [],
  });
  const [savedKey, setSavedKey] = React.useState("");
  const { date, meal, isTakeaway, participants, guests } = draft;
  function change(next: Partial<VisitDraft>) {
    setDraft((current) => ({ ...current, ...next }));
  }
  const [guestInputOpen, setGuestInputOpen] = React.useState(false);
  const [guestName, setGuestName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [confirmTakeaway, setConfirmTakeaway] = React.useState(false);

  const ownReview = (visit.visibleReviews ?? []).find(
    (review) => review.userId === state.currentUserId,
  );
  const scoredVisit = visitMealHasScore(meal);
  const originalScored = visitMealHasScore(visit.meal);
  const scoreBoundaryChanged = scoredVisit !== originalScored;
  const isBusy = busy || submitting;
  const takeawayChangesRatings =
    visit.isTakeaway !== true &&
    isTakeaway &&
    (visit.visibleReviews ?? []).some(
      (review) =>
        review.ratingVisible &&
        review.atmosphere != null &&
        reviewModelIncludesAtmosphere(review.reviewModel),
    );

  // Fälten fylls när flödet öppnas. En omladdning av gruppen i bakgrunden får
  // inte skriva över det som håller på att ändras.
  const filledRef = React.useRef(false);
  React.useEffect(() => {
    if (!open) {
      filledRef.current = false;
      return;
    }
    if (filledRef.current) return;
    filledRef.current = true;

    const editableIds = new Set(memberCandidates.map((member) => member.id));
    const initialParticipants = visit.participantIds.filter((id) => editableIds.has(id));
    const initial: VisitDraft = {
      date: visit.date.slice(0, 10),
      meal: visit.meal,
      isTakeaway: visit.isTakeaway === true,
      participants: initialParticipants.includes(state.currentUserId)
        ? initialParticipants
        : [state.currentUserId, ...initialParticipants],
      guests: (visit.participants ?? [])
        .filter((participant) => participant.status === "guest")
        .map((participant) => ({
          id: participant.id,
          persistedId: mode === "live" ? persistedGuestId(participant.id) : null,
          name: participant.name,
        })),
    };
    setDraft(initial);
    setSavedKey(draftKey(initial));
    setGuestInputOpen(false);
    setGuestName("");
    setConfirmTakeaway(false);
  }, [memberCandidates, mode, open, state.currentUserId, visit]);

  function toggleParticipant(id: string) {
    if (id === state.currentUserId) return;
    change({
      participants: participants.includes(id)
        ? participants.filter((item) => item !== id)
        : [...participants, id],
    });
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
    change({
      guests: [...guests, { id: `new-${Date.now()}-${guests.length}`, persistedId: null, name }],
    });
    closeGuestInput();
  }

  function validate(): boolean {
    if (!participants.includes(state.currentUserId)) {
      toast.error("Den som registrerade besöket måste vara deltagare.");
      return false;
    }
    return true;
  }

  async function save() {
    if (!canEdit || isBusy || !validate()) return;

    const initialGuestIds = new Set(
      (visit.participants ?? [])
        .filter((participant) => participant.status === "guest")
        .map((participant) => persistedGuestId(participant.id))
        .filter((id): id is string => Boolean(id)),
    );
    const keptGuestIds = new Set(
      guests.map((guest) => guest.persistedId).filter((id): id is string => Boolean(id)),
    );
    const typedGuest = normalizeGuestName(guestName);
    const removedGuestIds = [...initialGuestIds].filter((id) => !keptGuestIds.has(id));

    setBusy(true);
    try {
      await updateVisit(visit.id, {
        visitedOn: date,
        meal,
        isTakeaway: scoredVisit ? isTakeaway : false,
        participantIds: participants,
        guests: [
          ...guests.map((guest) => ({ id: guest.persistedId, name: guest.name })),
          // Ett skrivet gästnamn följer med även utan tryck på Lägg till.
          ...(typedGuest ? [{ id: null, name: typedGuest }] : []),
        ],
        removedGuestIds,
      });

      await onSaved();
      onOpenChange(false);
      toast.success("Besöket är uppdaterat.", { description: place.name });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte uppdatera besöket.");
    } finally {
      setBusy(false);
    }
  }

  function requestSave() {
    if (!canEdit || isBusy || !validate()) return;
    if (takeawayChangesRatings) {
      setConfirmTakeaway(true);
      return;
    }
    void save();
  }

  if (!canEdit) return null;

  const mealOptions: Visit["meal"][] =
    visit.meal === "kväll" ? ["kväll", ...VISIT_MEALS] : [...VISIT_MEALS];

  const removedReviewer = (visit.visibleReviews ?? []).some(
    (review) =>
      visit.participantIds.includes(review.userId) && !participants.includes(review.userId),
  );
  const externalCount = visit.externalParticipantCount ?? 0;
  const guestsEditable = visit.linkType !== "shared";

  return (
    <>
      <FlowLayer
        open={open}
        label="Redigera besök"
        title="Redigera besök"
        subtitle="Gäller alla grupper där besöket finns."
        stepKey="visit"
        onClose={() => onOpenChange(false)}
        dirty={(savedKey !== "" && draftKey(draft) !== savedKey) || guestName.trim().length > 0}
        discardDescription={`Det du har ändrat i besöket på ${place.name} sparas inte.`}
        busy={isBusy}
        returnFocusRef={returnFocusRef}
        footer={
          <Button
            type="button"
            className="min-h-12 w-full rounded-2xl text-base"
            onClick={requestSave}
            disabled={isBusy}
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Spara ändringar
          </Button>
        }
      >
        <div className="space-y-3">
          <VisitPlaceCard
            name={place.name}
            line={[place.area || place.city, state.group.name].filter(Boolean).join(" · ")}
          />
          <VisitWhenCard
            idPrefix="edit-visit"
            date={date}
            onDateChange={(next) => change({ date: next })}
            meals={mealOptions}
            meal={meal}
            onMealChange={(next) =>
              change(visitMealHasScore(next) ? { meal: next } : { meal: next, isTakeaway: false })
            }
            showTakeaway={scoredVisit}
            isTakeaway={isTakeaway}
            onTakeawayChange={(next) => change({ isTakeaway: next })}
            disabled={isBusy}
          />
          {scoreBoundaryChanged && ownReview ? (
            <div className="rounded-2xl bg-secondary/60 px-4 py-3">
              <p className="text-sm font-semibold">Omdömet bevaras</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
                Du ändrar mellan ett matbesök och {VISIT_MEAL_LABEL.dryck}. Det du redan har skrivit
                finns kvar, och du kan ändra det från besöket när du har sparat.
              </p>
            </div>
          ) : null}
          <VisitWhoCard
            idPrefix="edit-visit"
            members={memberCandidates}
            currentUserId={state.currentUserId}
            selectedIds={participants}
            onToggle={toggleParticipant}
            guests={guests}
            onRemoveGuest={(id) => change({ guests: guests.filter((guest) => guest.id !== id) })}
            guestInput={
              guestsEditable
                ? {
                    open: guestInputOpen,
                    name: guestName,
                    onNameChange: setGuestName,
                    onOpen: () => setGuestInputOpen(true),
                    onClose: closeGuestInput,
                    onAdd: addGuest,
                  }
                : undefined
            }
            disabled={isBusy}
          >
            {removedReviewer ? (
              <p role="status" className="text-[13px] leading-relaxed text-muted-foreground">
                Omdömen från personer du tar bort finns kvar, men räknas inte så länge de inte är
                med på besöket.
              </p>
            ) : null}
            {externalCount > 0 ? (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {externalCount} {externalCount === 1 ? "person" : "personer"} från en annan grupp
                var också med och ligger kvar på besöket.
              </p>
            ) : null}
            {guestsEditable ? null : (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Gäster ändras i gruppen där besöket registrerades.
              </p>
            )}
          </VisitWhoCard>
        </div>
      </FlowLayer>
      <AlertDialog open={confirmTakeaway} onOpenChange={setConfirmTakeaway}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Spara som hämtmat?</AlertDialogTitle>
            <AlertDialogDescription>
              Atmosfär döljs och räknas inte med vid hämtmat. Omdömena finns kvar, men
              helhetsbetygen kan ändras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isBusy}>Gå tillbaka</AlertDialogCancel>
            <AlertDialogAction disabled={isBusy} onClick={() => void save()}>
              Spara som hämtmat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
