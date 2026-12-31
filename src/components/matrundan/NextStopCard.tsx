import * as React from "react";
import { Link, useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Flag,
  Loader2,
  MoreHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ClosedBadge } from "@/components/matrundan/ClosedBadge";
import {
  playHomeArrival,
  playQueueArrival,
  type DrawDeparture,
} from "@/components/matrundan/next-stop-arrival";
import { NextStopDraw, QueueDrawSheet } from "@/components/matrundan/NextStopDraw";
import { NextStopHeading } from "@/components/matrundan/NextStopHeading";
import { PlacePlate } from "@/components/matrundan/PlacePlate";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import {
  ContextPanel,
  ContextPanelAnchor,
  ContextPanelBody,
  ContextPanelContent,
  ContextPanelDescription,
  ContextPanelFooter,
  ContextPanelHeader,
  ContextPanelTitle,
} from "@/components/ui/context-panel";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { drawCandidates, drawKey, keptDrawSession } from "@/lib/matrundan/next-stop-draw";
import {
  defaultNextStopDateValue,
  formatNextStopDate,
  isPastDateValue,
  localDateValue,
} from "@/lib/matrundan/next-stop-date";
import {
  canWithdrawNextStopProposal,
  nextStopProposalRevealStorageKey,
  type NextStopDayResponseValue,
} from "@/lib/matrundan/next-stop-v2";
import { resolvePlaceSymbol } from "@/lib/matrundan/place-symbol";
import { useStore } from "@/lib/matrundan/store";
import { CATEGORY_LABEL, type NextStopPlaceProposal, type Place } from "@/lib/matrundan/types";
import { useNextStopV2 } from "@/lib/matrundan/use-next-stop-v2";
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

type ProposalItem = {
  proposal: NextStopPlaceProposal;
  place: Place;
};

type DrawChoice = {
  /** Valet gjordes i arket och blir ett av gruppens förslag. */
  queue: boolean;
  restore?: () => void;
  departure: DrawDeparture | null;
};

type DayResponse = {
  memberId: string;
  response: NextStopDayResponseValue;
  updatedAt: string;
};

export function NextStopCard({
  activePlaces,
  canWrite,
  onRegisterVisit,
}: {
  activePlaces: Place[];
  canWrite: boolean;
  onRegisterVisit: (placeId: string) => void;
}) {
  const { state, getPlace } = useStore();
  const {
    nextStop,
    dayResponses,
    backendReady,
    propose,
    select,
    withdraw,
    setProposalComment,
    setSchedule,
    setDayResponse,
  } = useNextStopV2();
  /** Dagsvaren och dagvalet är två steg i samma yta (Issue #578, B2). */
  const dayRowRef = React.useRef<HTMLButtonElement>(null);
  const [dayStep, setDayStep] = React.useState<DayStep | null>(null);
  const [date, setDate] = React.useState(defaultNextStopDateValue);
  const [comment, setComment] = React.useState<{ id: string; mode: CommentMode } | null>(null);
  const [switching, setSwitching] = React.useState<NextStopPlaceProposal | null>(null);
  const [activeCarouselIndex, setActiveCarouselIndex] = React.useState(0);
  const carouselViewportRef = React.useRef<HTMLDivElement | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  /** Ett valt förslag som ännu inte syns i gruppens planering. */
  const [chosenPlaceId, setChosenPlaceId] = React.useState<string | null>(null);
  const router = useRouter();
  // Den som läste om ett förslag från arket och går tillbaka kommer tillbaka till arket.
  const [queueDrawOpen, setQueueDrawOpen] = React.useState(
    () =>
      keptDrawSession(
        drawKey(
          state.currentUserId,
          state.group.id,
          router.state.location.state.__TSR_key,
          "queue",
        ),
      ) !== null,
  );

  const proposals = React.useMemo<ProposalItem[]>(
    () =>
      (nextStop?.proposals ?? [])
        .map((proposal) => ({ proposal, place: getPlace(proposal.placeId) }))
        .filter((item): item is ProposalItem => Boolean(item.place)),
    [getPlace, nextStop?.proposals],
  );
  const focusedItem =
    proposals.find((item) => item.place.id === nextStop?.selectedPlaceId) ?? proposals[0];
  const focusedPlace = focusedItem?.place;
  const focusedProposalId = focusedItem?.proposal.id ?? null;
  const otherProposals = React.useMemo(
    () =>
      focusedProposalId
        ? proposals
            .filter((item) => item.proposal.id !== focusedProposalId)
            .sort(
              (left, right) =>
                new Date(left.proposal.createdAt).getTime() -
                new Date(right.proposal.createdAt).getTime(),
            )
        : [],
    [focusedProposalId, proposals],
  );
  const carouselItems = React.useMemo(
    () => (focusedItem ? [focusedItem, ...otherProposals] : []),
    [focusedItem, otherProposals],
  );
  const plannedDate = focusedItem ? (nextStop?.plannedDate ?? null) : null;
  const passed = plannedDate ? isPastDateValue(plannedDate) : false;
  const canInteract = canWrite && backendReady;
  const proposedPlaceIds = React.useMemo(
    () => new Set(proposals.map((item) => item.place.id)),
    [proposals],
  );

  React.useEffect(() => {
    setActiveCarouselIndex(0);
    const resetFrame = window.requestAnimationFrame(() => {
      const viewport = carouselViewportRef.current;
      if (viewport) viewport.scrollLeft = 0;
    });
    return () => window.cancelAnimationFrame(resetFrame);
  }, [focusedPlace?.id]);

  React.useEffect(() => {
    const maxIndex = Math.max(0, carouselItems.length - 1);
    setActiveCarouselIndex((current) => {
      const nextIndex = Math.min(current, maxIndex);
      if (nextIndex !== current) {
        const viewport = carouselViewportRef.current;
        if (viewport) viewport.scrollLeft = viewport.clientWidth * nextIndex;
      }
      return nextIndex;
    });
  }, [carouselItems.length]);

  React.useEffect(() => {
    if (typeof window === "undefined" || carouselItems.length < 2) return;
    const storageKey = nextStopProposalRevealStorageKey();
    const revealPlaceId = window.sessionStorage.getItem(storageKey);
    if (!revealPlaceId) return;
    const revealIndex = carouselItems.findIndex((item) => item.place.id === revealPlaceId);
    if (revealIndex < 0) return;

    setActiveCarouselIndex(revealIndex);
    const revealFrame = window.requestAnimationFrame(() => {
      const viewport = carouselViewportRef.current;
      if (viewport) viewport.scrollLeft = viewport.clientWidth * revealIndex;
    });
    const consumeTimer = window.setTimeout(() => {
      if (window.sessionStorage.getItem(storageKey) === revealPlaceId) {
        window.sessionStorage.removeItem(storageKey);
      }
    }, 300);

    return () => {
      window.cancelAnimationFrame(revealFrame);
      window.clearTimeout(consumeTimer);
    };
  }, [carouselItems]);

  /** Hur valet gjordes. Från arket finns inget kort att lägga tillbaka stället i. */
  const choiceRef = React.useRef<DrawChoice>({ queue: false, departure: null });
  const withdrawRef = React.useRef(withdraw);
  React.useEffect(() => {
    withdrawRef.current = withdraw;
  });

  // Före första målningen, annars hinner det färdiga kortet blinka till.
  React.useLayoutEffect(() => {
    if (!chosenPlaceId) return;
    const index = carouselItems.findIndex((item) => item.place.id === chosenPlaceId);
    const viewport = carouselViewportRef.current;
    const slide = viewport?.children[index];
    if (index < 0 || !viewport || !(slide instanceof HTMLElement)) return;
    const { queue, departure } = choiceRef.current;
    if (queue) {
      viewport.scrollLeft = viewport.clientWidth * index;
      if (departure) playQueueArrival(slide, departure);
      return;
    }
    if (index > 0) return;
    if (departure) playHomeArrival(slide, departure);
    // Knappen man tryckte på är borta, så fokus följer med till stället.
    slide.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
  }, [carouselItems, chosenPlaceId]);

  React.useEffect(() => {
    if (!chosenPlaceId) return;
    const chosen = proposals.find((item) => item.place.id === chosenPlaceId);
    if (!chosen) {
      // Kommer läsningen aldrig fram ska knapparna gå att använda igen.
      const timer = window.setTimeout(() => setChosenPlaceId(null), 10_000);
      return () => window.clearTimeout(timer);
    }
    setChosenPlaceId(null);
    const { proposal, place } = chosen;
    const choice = choiceRef.current;
    setQueueDrawOpen(false);
    toast.success(
      nextStop?.selectedPlaceId === place.id
        ? `${place.name} är gruppens nästa ställe.`
        : choice.queue
          ? `${place.name} lades till bland förslagen på nästa ställe.`
          : `Gruppen har redan ett nästa ställe. ${place.name} ligger bland förslagen.`,
      // Hann någon annan föreslå samma ställe är det inte ditt att ångra.
      proposal.proposedBy === state.currentUserId
        ? {
            action: {
              label: "Ångra",
              onClick: () => {
                choice.restore?.();
                withdrawRef.current(proposal.id).catch((error: unknown) => {
                  toast.error(error instanceof Error ? error.message : "Det gick inte att ångra.");
                });
              },
            },
          }
        : undefined,
    );
  }, [chosenPlaceId, nextStop?.selectedPlaceId, proposals, state.currentUserId]);

  async function run(key: string, operation: () => Promise<void>, success?: string) {
    if (busy) return;
    setBusy(key);
    try {
      await operation();
      if (success) toast.success(success);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte uppdatera nästa ställe.");
    } finally {
      setBusy(null);
    }
  }

  /** Från menyn eller Välj dag: dagvalet direkt, utan väg tillbaka till svaren. */
  function openSchedule() {
    setDate(plannedDate ?? defaultNextStopDateValue());
    setDayStep("change");
  }

  /** Från dagsvaren: dagvalet i samma yta, med väg tillbaka till svaren. */
  function editScheduleFromAnswers() {
    setDate(plannedDate ?? defaultNextStopDateValue());
    setDayStep("change-from-answers");
  }

  async function saveSchedule() {
    if (!canSaveDate(date, plannedDate)) return;
    await run(
      "schedule",
      async () => {
        await setSchedule(date);
        setDayStep(null);
      },
      plannedDate ? "Dagen är ändrad." : "Dagen är vald.",
    );
  }

  async function removeDate() {
    await run(
      "remove-date",
      async () => {
        await setSchedule(null);
        setDayStep(null);
      },
      "Dagen är borttagen.",
    );
  }

  async function respondToDay(response: NextStopDayResponseValue) {
    const own = dayResponses.find((item) => item.memberId === state.currentUserId)?.response;
    await run(
      `day-response:${response}`,
      () => setDayResponse(own === response ? null : response),
      own === response
        ? "Ditt svar är borttaget."
        : response === "can"
          ? "Du kan den dagen."
          : "Du kan inte den dagen.",
    );
  }

  function openQueueDraw() {
    if (drawCandidates(activePlaces, state.visits, proposedPlaceIds).length === 0) {
      toast.info("Alla ställen i gruppens samling finns redan i planeringen.");
      return;
    }
    setQueueDrawOpen(true);
  }

  /**
   * Väljer det privata förslaget. Bekräftelsen väntar tills gruppens planering
   * har lästs om, eftersom någon annan kan ha hunnit före (se effekten nedan).
   */
  async function chooseSuggestion(place: Place, choice: DrawChoice) {
    if (busy || chosenPlaceId) return;
    choiceRef.current = choice;
    const revealKey = nextStopProposalRevealStorageKey();
    // Karusellen visar det nya stället när det har kommit med.
    if (choice.queue) window.sessionStorage.setItem(revealKey, place.id);
    setChosenPlaceId(place.id);
    setBusy("choose");
    try {
      await propose(place.id);
    } catch (error) {
      if (choice.queue) window.sessionStorage.removeItem(revealKey);
      setChosenPlaceId(null);
      toast.error(error instanceof Error ? error.message : "Kunde inte uppdatera nästa ställe.");
    } finally {
      setBusy(null);
    }
  }

  async function confirmSwitch() {
    if (!switching) return;
    const place = getPlace(switching.placeId);
    await run(
      `select:${switching.id}`,
      async () => {
        await select(switching.id);
        setSwitching(null);
      },
      place ? `${place.name} är gruppens nästa ställe.` : "Nästa ställe är bytt.",
    );
  }

  function withdrawProposal(item: ProposalItem) {
    void run(
      `withdraw:${item.proposal.id}`,
      () => withdraw(item.proposal.id),
      "Förslaget är borttaget.",
    );
  }

  async function clearPassedDate() {
    await run(
      "passed",
      () => setSchedule(null),
      focusedPlace
        ? `Dagen är borttagen. ${focusedPlace.name} ligger kvar som nästa ställe.`
        : "Dagen är borttagen.",
    );
  }

  function changeCarouselIndex(index: number) {
    const nextIndex = Math.min(Math.max(index, 0), Math.max(0, carouselItems.length - 1));
    const viewport = carouselViewportRef.current;
    if (!viewport) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewport.scrollTo({
      left: viewport.clientWidth * nextIndex,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }

  function handleCarouselScroll(event: React.UIEvent<HTMLDivElement>) {
    const viewport = event.currentTarget;
    if (viewport.clientWidth === 0) return;
    const nextIndex = Math.min(
      Math.max(Math.round(viewport.scrollLeft / viewport.clientWidth), 0),
      Math.max(0, carouselItems.length - 1),
    );
    setActiveCarouselIndex((current) => (current === nextIndex ? current : nextIndex));
  }

  const commentItem = proposals.find(({ proposal }) => proposal.id === comment?.id);
  const commentDialog =
    comment &&
    commentItem &&
    (comment.mode === "read" ||
      (canInteract && commentItem.proposal.proposedBy === state.currentUserId)) ? (
      <ProposalCommentDialog
        key={comment.id}
        item={commentItem}
        mode={comment.mode}
        busy={busy !== null}
        onClose={() => setComment(null)}
        onSave={(value) =>
          void run(
            "comment",
            async () => {
              await setProposalComment(comment.id, value);
              setComment(null);
            },
            value ? "Kommentaren är sparad." : "Kommentaren är borttagen.",
          )
        }
      />
    ) : null;
  function commentOptions({ proposal }: ProposalItem) {
    if (!canInteract || proposal.proposedBy !== state.currentUserId) return null;
    return (
      <>
        <DropdownMenuItem onSelect={() => setComment({ id: proposal.id, mode: "edit" })}>
          {proposal.comment ? "Ändra kommentar" : "Lägg till en kommentar"}
        </DropdownMenuItem>
        {proposal.comment ? (
          <DropdownMenuItem onSelect={() => setComment({ id: proposal.id, mode: "remove" })}>
            Ta bort kommentar
          </DropdownMenuItem>
        ) : null}
      </>
    );
  }
  const readFocused = () =>
    focusedItem && setComment({ id: focusedItem.proposal.id, mode: "read" });
  const datedComment = focusedItem?.proposal.comment ? (
    <button
      type="button"
      className="self-start text-sm font-medium text-primary underline-offset-4 hover:underline py-1"
      onClick={readFocused}
    >
      Visa kommentar
    </button>
  ) : null;

  if (passed && plannedDate && focusedItem) {
    return (
      <section>
        <NextStopHeading queuedCount={otherProposals.length} />
        <Card className={selectedPlanCard}>
          <PlanPlace item={focusedItem}>
            {canInteract && focusedItem.proposal.proposedBy === state.currentUserId ? (
              <ProposalMenu
                placeName={focusedItem.place.name}
                busy={busy !== null}
                commentOptions={commentOptions(focusedItem)}
              />
            ) : null}
          </PlanPlace>
          {datedComment}
          {commentDialog}
          <div className={detailRow}>
            <CalendarDays className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <h2 className="font-semibold">Blev det av?</h2>
              <p className="text-sm text-muted-foreground">
                {formatNextStopDate(plannedDate, null)}
              </p>
            </div>
          </div>
          {canWrite ? (
            <div className="grid grid-cols-[1fr_2.5fr] gap-2">
              <Button
                type="button"
                variant="outline"
                className={quietAction}
                onClick={() => void clearPassedDate()}
                disabled={!canInteract || busy !== null}
              >
                {busy === "passed" ? <Loader2 className="animate-spin" /> : null}
                Nej
              </Button>
              <Button
                type="button"
                className={primaryAction}
                onClick={() => onRegisterVisit(focusedItem.place.id)}
                disabled={busy !== null}
              >
                <Check /> Ja, registrera besöket
              </Button>
            </div>
          ) : null}
        </Card>
      </section>
    );
  }

  if (!focusedItem) {
    if (activePlaces.length > 0) {
      if (canInteract) {
        return (
          <NextStopDraw
            key={`${state.currentUserId}:${state.group.id}`}
            activePlaces={activePlaces}
            choosing={busy === "choose" || chosenPlaceId !== null}
            onChoose={(place, restore, departure) =>
              void chooseSuggestion(place, { queue: false, restore, departure })
            }
          />
        );
      }
      return (
        <section>
          <NextStopHeading />
          <Link
            to="/matstallen"
            className="flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card px-4 py-3 font-medium text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary shadow-sm hover:bg-accent/35 focus-visible:ring-2 focus-visible:ring-ring"
          >
            Visa matställen
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      );
    }
    return (
      <section>
        <NextStopHeading />
        <Card className="rounded-3xl border-dashed border-border bg-card p-6 text-center shadow-sm">
          <h2 className="font-display text-xl">
            {canWrite ? "Börja med ett ställe" : "Inga matställen ännu"}
          </h2>
          {canWrite ? (
            <>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                Lägg till ett ställe ni är nyfikna på. Sedan kan gruppen välja vad som blir nästa
                ställe.
              </p>
              <Button asChild className="mt-4">
                <Link to="/matstallen" search={{ add: "place" }}>
                  Lägg till första stället
                </Link>
              </Button>
            </>
          ) : null}
        </Card>
      </section>
    );
  }

  const own = ownDayResponseSummary(dayResponses, state.currentUserId);
  const today = plannedDate === localDateValue(new Date());
  const ask = canInteract && !!plannedDate && !today && !own.answered;
  const register = () => onRegisterVisit(focusedItem.place.id);
  const openAnswers = () => setDayStep("answers");
  const canRemoveFocused = canInteract && canWithdrawNextStopProposal(state, focusedItem.proposal);
  const showFocusedActions = canInteract && (Boolean(plannedDate) || canRemoveFocused);

  return (
    <section>
      <NextStopHeading
        queuedCount={otherProposals.length}
        busy={busy}
        onSuggest={canInteract && proposals.length < 5 ? openQueueDraw : undefined}
      />
      {canInteract ? (
        <QueueDrawSheet
          open={queueDrawOpen}
          onOpenChange={setQueueDrawOpen}
          activePlaces={activePlaces}
          proposedPlaceIds={proposedPlaceIds}
          choosing={busy === "choose" || chosenPlaceId !== null}
          onChoose={(place, _restore, departure) =>
            void chooseSuggestion(place, { queue: true, departure })
          }
        />
      ) : null}

      <div
        className="relative"
        role="region"
        aria-roledescription="karusell"
        aria-label="Nästa ställe och förslag"
      >
        <div
          ref={carouselViewportRef}
          data-testid="next-stop-carousel-viewport"
          className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onScroll={handleCarouselScroll}
        >
          {carouselItems.map((item, index) => {
            const selected = item.proposal.id === focusedItem.proposal.id;
            const active = index === activeCarouselIndex;
            return (
              <div
                key={item.proposal.id}
                className="w-full shrink-0 snap-center"
                aria-hidden={!active}
                inert={!active}
              >
                {selected ? (
                  <Card className={selectedPlanCard}>
                    <PlanPlace item={focusedItem}>
                      {showFocusedActions ? (
                        <FocusedActionsMenu
                          commentOptions={commentOptions(focusedItem)}
                          plannedDate={plannedDate}
                          canRemove={canRemoveFocused}
                          busy={busy}
                          onRegister={ask ? register : undefined}
                          onEditDate={openSchedule}
                          onRemoveDate={() => void removeDate()}
                          onWithdraw={() => withdrawProposal(focusedItem)}
                        />
                      ) : null}
                    </PlanPlace>
                    <DayPanel
                      step={dayStep}
                      onStepChange={setDayStep}
                      placeName={focusedItem.place.name}
                      plannedDate={plannedDate}
                      date={date}
                      onDateChange={setDate}
                      responses={dayResponses}
                      currentUserId={state.currentUserId}
                      members={state.members}
                      canInteract={canInteract}
                      busy={busy}
                      onRespond={(response) => void respondToDay(response)}
                      onEditDate={editScheduleFromAnswers}
                      onRemoveDate={() => void removeDate()}
                      onSave={() => void saveSchedule()}
                    >
                      <div data-arrive="fade" className="flex flex-1 flex-col gap-2.5">
                        {plannedDate ? (
                          <button
                            type="button"
                            className={detailRow + " w-full text-left hover:bg-secondary"}
                            ref={dayRowRef}
                            onClick={openAnswers}
                            aria-label={`Öppna dagsvaren för ${formatNextStopDate(plannedDate, null)}. ${canInteract ? own.text : ""} ${dayResponseSummary(dayResponses)}`}
                          >
                            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                              <CalendarDays className="size-5" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold">
                                {today ? "I dag" : formatNextStopDate(plannedDate, null)}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {ask ? (
                                  <strong className="text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary">
                                    Kan du? ·{" "}
                                  </strong>
                                ) : null}
                                {today && canInteract && own.answered ? own.text + " · " : null}
                                {dayResponseSummary(dayResponses)}
                              </span>
                            </span>
                            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                          </button>
                        ) : (
                          <ProposalDetail
                            note={focusedItem.proposal.comment}
                            onRead={readFocused}
                          />
                        )}
                        {plannedDate ? datedComment : null}
                        {canWrite ? (
                          <PlanActions
                            ask={ask}
                            busy={busy}
                            onRegister={register}
                            onRespond={(response) => {
                              // Svarsknapparna försvinner vid sparat svar.
                              dayRowRef.current?.focus({ preventScroll: true });
                              void respondToDay(response);
                            }}
                            onPlan={
                              canInteract && !today
                                ? plannedDate
                                  ? openAnswers
                                  : openSchedule
                                : undefined
                            }
                            answer={plannedDate && own.answered ? own.text : null}
                          />
                        ) : null}
                      </div>
                    </DayPanel>
                  </Card>
                ) : (
                  <AlternativeProposalCard
                    commentOptions={commentOptions(item)}
                    onRead={() => setComment({ id: item.proposal.id, mode: "read" })}
                    item={item}
                    previousPlaceName={
                      carouselItems[index - 1]?.place.name ?? focusedItem.place.name
                    }
                    canInteract={canInteract}
                    busy={busy}
                    onSwitch={() => setSwitching(item.proposal)}
                    onWithdraw={() => withdrawProposal(item)}
                  />
                )}
              </div>
            );
          })}
        </div>

        {carouselItems.length > 1 ? (
          <NextStopCarouselControls
            items={carouselItems}
            activeIndex={activeCarouselIndex}
            onSelect={changeCarouselIndex}
          />
        ) : null}
      </div>

      {commentDialog}
      <SwitchDialog
        proposal={switching}
        currentPlace={focusedItem.place}
        plannedDate={plannedDate}
        getPlace={getPlace}
        busy={busy}
        onClose={() => setSwitching(null)}
        onConfirm={() => void confirmSwitch()}
      />
    </section>
  );
}

function proposerLabel(
  proposal: NextStopPlaceProposal,
  state: ReturnType<typeof useStore>["state"],
): string {
  if (!proposal.proposedBy) return "Föreslaget tidigare";
  const member = state.members.find((item) => item.id === proposal.proposedBy);
  return member
    ? `${member.avatar ? `${member.avatar} ` : ""}${member.name} föreslog`
    : "Föreslaget tidigare";
}

const planCard = "flex h-full flex-col gap-3 rounded-3xl bg-card p-3.5 shadow-sm";
const selectedPlanCard = planCard + " border-primary/40";
const detailRow =
  "flex min-h-14 flex-1 items-center gap-3 rounded-2xl bg-secondary/45 px-3 py-2 text-[0.9375rem]";
const action = "h-auto min-h-12 whitespace-normal rounded-xl px-2 py-2 leading-snug";
const primaryAction =
  action +
  " bg-[color-mix(in_srgb,var(--primary)_85%,black)] hover:bg-[color-mix(in_srgb,var(--primary)_78%,black)] dark:bg-primary dark:hover:bg-primary/90";
const quietAction = action + " bg-transparent text-muted-foreground shadow-none";
const answerAction =
  action +
  " bg-primary/10 text-[color:color-mix(in_srgb,var(--primary)_78%,black)] hover:bg-primary/15 dark:text-primary";

function PlanPlace({
  item,
  alternative = false,
  children,
}: {
  item: ProposalItem;
  alternative?: boolean;
  children?: React.ReactNode;
}) {
  const { state } = useStore();
  const { place, proposal } = item;
  return (
    <div
      className="relative"
      data-next-stop-proposal={alternative ? undefined : "selected"}
      data-next-stop-place-id={place.id}
    >
      <Link
        to="/matstallen/$placeId"
        params={{ placeId: place.id }}
        aria-label={`Öppna ${place.name}`}
        className="flex items-start gap-3 rounded-xl outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        <PlacePlate
          symbol={resolvePlaceSymbol(place)}
          className={alternative ? "size-16" : "size-[4.5rem]"}
          accent={!alternative}
        />
        <div className="min-w-0 flex-1">
          <div
            data-arrive="fade"
            className={`flex min-h-5 flex-wrap items-center gap-1.5 text-xs text-muted-foreground ${children ? "pr-9" : ""}`}
          >
            {alternative ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-mustard/40 px-2 py-0.5 text-[11px] font-medium text-mustard-foreground">
                <Flag className="size-3" /> Förslag
              </span>
            ) : (
              <span className="sr-only">Nästa ställe</span>
            )}
            {place.permanentlyClosed ? <ClosedBadge /> : null}
            <span className="min-w-0 flex-1 truncate">
              {CATEGORY_LABEL[place.category]}
              {place.address || place.city ? (
                <span
                  className={
                    alternative || place.permanentlyClosed ? "hidden sm:inline" : undefined
                  }
                >
                  {" "}
                  · {place.address || place.city}
                </span>
              ) : null}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <h2
              data-arrive="name"
              className="min-w-0 font-display text-xl font-semibold leading-tight [overflow-wrap:anywhere] sm:text-2xl"
            >
              {place.name}
            </h2>
            <ChevronRight
              data-arrive="fade"
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
          <p data-arrive="fade" className="mt-0.5 truncate text-[0.8125rem] text-muted-foreground">
            {proposerLabel(proposal, state)}
          </p>
        </div>
      </Link>
      {children ? (
        <div data-arrive="fade" className="absolute -right-1.5 -top-2">
          {children}
        </div>
      ) : null}
    </div>
  );
}

type CommentMode = "read" | "edit" | "remove";

function ProposalCommentDialog({
  item,
  mode,
  busy,
  onClose,
  onSave,
}: {
  item: ProposalItem;
  mode: CommentMode;
  busy: boolean;
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  const { state } = useStore();
  const original = item.proposal.comment ?? "";
  const [value, setValue] = React.useState(original);
  const length = Array.from(value).length;
  const remove = mode === "remove";
  const title =
    mode === "read"
      ? "Kommentar"
      : remove
        ? "Ta bort kommentaren?"
        : original
          ? "Ändra kommentar"
          : "Lägg till en kommentar";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent closeButtonDisabled={busy}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {proposerLabel(item.proposal, state)} {item.place.name}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {mode === "edit" ? (
            <label className="block text-sm font-medium">
              Vad lockar med stället?
              <Textarea
                className="mt-2 rounded-xl"
                rows={3}
                aria-invalid={length > 280}
                value={value}
                disabled={busy}
                onChange={(event) => setValue(event.target.value)}
              />
              <span aria-hidden className="mt-1 block text-right text-xs text-muted-foreground">
                {length}/280
              </span>
              {length > 280 ? (
                <span role="alert" className="text-destructive">
                  Korta kommentaren till högst 280 tecken.
                </span>
              ) : null}
            </label>
          ) : (
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{original}</p>
          )}
        </DialogBody>
        {mode !== "read" ? (
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Avbryt
            </Button>
            <Button
              type="button"
              variant={remove ? "destructive" : "default"}
              disabled={
                busy || (!remove && (!value.trim() || length > 280 || value.trim() === original))
              }
              onClick={() => onSave(remove ? "" : value.trim())}
            >
              {remove ? "Ta bort kommentar" : "Spara"}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ProposalDetail({
  note,
  previousPlaceName,
  onRead,
}: {
  note?: string | null;
  previousPlaceName?: string;
  onRead: () => void;
}) {
  if (note)
    return (
      <button
        type="button"
        onClick={onRead}
        className="flex min-h-14 flex-1 items-center px-1 text-left"
      >
        <span
          className={`line-clamp-2 border-l-2 pl-3 text-sm text-muted-foreground [overflow-wrap:anywhere] ${previousPlaceName ? "border-mustard" : "border-primary/40"}`}
        >
          {note}
        </span>
        <ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    );
  return (
    <div className={detailRow + " text-muted-foreground"}>
      {previousPlaceName ? (
        <CornerDownRight className="size-5 shrink-0" />
      ) : (
        <CalendarDays className="size-5 shrink-0" />
      )}
      <span className="line-clamp-2 text-sm [overflow-wrap:anywhere]">
        {previousPlaceName ? `Efter ${previousPlaceName}` : "Ingen dag vald än"}
      </span>
    </div>
  );
}

function responseCounts(responses: DayResponse[]) {
  return responses.reduce(
    (counts, response) => {
      counts[response.response] += 1;
      return counts;
    },
    { can: 0, cannot: 0 },
  );
}

function dayResponseSummary(responses: DayResponse[]): string {
  const counts = responseCounts(responses);
  if (counts.can === 0 && counts.cannot === 0) return "Ingen har svarat än";
  return [
    counts.can > 0 ? `${counts.can} kan` : null,
    counts.cannot > 0 ? `${counts.cannot} kan inte` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function ownDayResponseSummary(
  responses: DayResponse[],
  currentUserId: string,
): { text: string; answered: boolean } {
  const response = responses.find((item) => item.memberId === currentUserId)?.response;
  if (response === "can") return { text: "Du kan", answered: true };
  if (response === "cannot") return { text: "Du kan inte", answered: true };
  return { text: "Du har inte svarat än", answered: false };
}

function PlanActions({
  ask,
  busy,
  onRegister,
  onRespond,
  onPlan,
  answer,
}: {
  ask: boolean;
  busy: string | null;
  onRegister: () => void;
  onRespond: (response: NextStopDayResponseValue) => void;
  onPlan?: () => void;
  answer: string | null;
}) {
  if (ask)
    return (
      <div className="grid grid-cols-2 gap-2">
        {(["can", "cannot"] as const).map((value) => (
          <Button
            key={value}
            type="button"
            variant="ghost"
            className={answerAction}
            disabled={busy !== null}
            onClick={() => onRespond(value)}
          >
            {busy === `day-response:${value}` ? (
              <Loader2 className="animate-spin" />
            ) : value === "can" ? (
              <Check />
            ) : (
              <X />
            )}
            {value === "can" ? "Jag kan" : "Jag kan inte"}
          </Button>
        ))}
      </div>
    );
  if (!onPlan)
    return (
      <Button type="button" className={primaryAction} onClick={onRegister} disabled={busy !== null}>
        <Check /> Registrera besök
      </Button>
    );
  return (
    <div className="grid grid-cols-[1.1fr_1fr] gap-2">
      <Button
        type="button"
        variant="outline"
        className={quietAction}
        disabled={busy !== null}
        onClick={onRegister}
      >
        Registrera besök
      </Button>
      <Button
        type="button"
        variant={answer ? "ghost" : "default"}
        className={answer ? answerAction : primaryAction}
        onClick={onPlan}
        aria-label={answer ? `${answer}. Ändra ditt svar` : undefined}
      >
        {answer ? (
          <>
            {answer} <ChevronDown />
          </>
        ) : (
          <>
            <CalendarDays /> Välj dag
          </>
        )}
      </Button>
    </div>
  );
}

function AlternativeProposalCard({
  commentOptions,
  onRead,
  item,
  previousPlaceName,
  canInteract,
  busy,
  onSwitch,
  onWithdraw,
}: {
  commentOptions: React.ReactNode;
  onRead: () => void;
  item: ProposalItem;
  previousPlaceName: string;
  canInteract: boolean;
  busy: string | null;
  onSwitch: () => void;
  onWithdraw: () => void;
}) {
  const { state } = useStore();
  const canRemove = canInteract && canWithdrawNextStopProposal(state, item.proposal);

  return (
    <Card
      className={planCard + " border-border/70"}
      data-next-stop-proposal="alternative"
      data-next-stop-place-id={item.place.id}
    >
      <PlanPlace item={item} alternative>
        {canRemove ? (
          <ProposalMenu
            commentOptions={commentOptions}
            placeName={item.place.name}
            busy={busy === `withdraw:${item.proposal.id}`}
            onWithdraw={onWithdraw}
          />
        ) : null}
      </PlanPlace>
      <ProposalDetail
        note={item.proposal.comment}
        previousPlaceName={previousPlaceName}
        onRead={onRead}
      />
      {canInteract ? (
        <Button type="button" className={primaryAction} onClick={onSwitch} disabled={busy !== null}>
          Gör till nästa ställe
        </Button>
      ) : null}
    </Card>
  );
}

function CarouselArrow({
  direction,
  placeName,
  onClick,
}: {
  direction: "previous" | "next";
  placeName?: string;
  onClick: () => void;
}) {
  const previous = direction === "previous";
  return (
    <button
      type="button"
      className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={
        previous
          ? `Föregående ställe${placeName ? `: ${placeName}` : ""}`
          : `Nästa ställe${placeName ? `: ${placeName}` : ""}`
      }
      onClick={onClick}
    >
      {previous ? (
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      ) : (
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      )}
    </button>
  );
}

function NextStopCarouselControls({
  items,
  activeIndex,
  onSelect,
}: {
  items: ProposalItem[];
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="flex items-center justify-center gap-1">
      <div className="size-11">
        {activeIndex > 0 && (
          <CarouselArrow
            direction="previous"
            placeName={items[activeIndex - 1]?.place.name}
            onClick={() => onSelect(activeIndex - 1)}
          />
        )}
      </div>
      <div className="flex items-center" aria-label="Välj mellan nästa ställe och förslag">
        {items.map((item, index) => {
          const active = index === activeIndex;
          const label =
            index === 0
              ? `Visa nästa ställe: ${item.place.name}`
              : `Visa förslag: ${item.place.name}`;
          return (
            <button
              key={item.proposal.id}
              type="button"
              className="grid h-11 w-8 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={label}
              aria-current={active ? "true" : undefined}
              onClick={() => onSelect(index)}
            >
              <span
                className={[
                  "block h-1.5 rounded-full transition-all",
                  active ? "w-4 bg-primary" : "w-1.5 bg-muted-foreground/35",
                ].join(" ")}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
      <div className="size-11">
        {activeIndex < items.length - 1 && (
          <CarouselArrow
            direction="next"
            placeName={items[activeIndex + 1]?.place.name}
            onClick={() => onSelect(activeIndex + 1)}
          />
        )}
      </div>
      <span data-testid="next-stop-carousel-position" className="sr-only" aria-live="polite">
        {activeIndex + 1} av {items.length}
      </span>
    </div>
  );
}

/**
 * Dagsvaren och dagvalet i samma yta (Issue #578, B2/L10).
 *
 * `answers` visar gruppens svar. `change-from-answers` är dagvalet med väg
 * tillbaka till svaren. `change` är dagvalet direkt, från menyn eller Välj dag.
 * Esc och Stäng stänger hela ytan.
 */
type DayStep = "answers" | "change" | "change-from-answers";

/** Bara en annan giltig dag kan sparas. */
function canSaveDate(date: string, plannedDate: string | null) {
  return Boolean(date) && !isPastDateValue(date) && date !== plannedDate;
}

const DAY_FIELD_ID = "next-stop-v2-date";

function DayPanel({
  step,
  onStepChange,
  placeName,
  plannedDate,
  date,
  onDateChange,
  responses,
  currentUserId,
  members,
  canInteract,
  busy,
  onRespond,
  onEditDate,
  onRemoveDate,
  onSave,
  children,
}: {
  step: DayStep | null;
  onStepChange: (step: DayStep | null) => void;
  placeName: string;
  plannedDate: string | null;
  date: string;
  onDateChange: (date: string) => void;
  responses: DayResponse[];
  currentUserId: string;
  members: ReturnType<typeof useStore>["state"]["members"];
  canInteract: boolean;
  busy: string | null;
  onRespond: (response: NextStopDayResponseValue) => void;
  onEditDate: () => void;
  onRemoveDate: () => void;
  onSave: () => void;
  /** Dagraden, som ytan står vid på bred skärm. */
  children: React.ReactElement;
}) {
  const showAnswers = step === "answers" && Boolean(plannedDate);
  const open = step !== null && (step !== "answers" || Boolean(plannedDate));
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const previousStep = React.useRef(step);

  // Ett steg inom ytan flyttar fokus till det nya stegets uppgift: dagfältet
  // fram, knappen Ändra dag tillbaka.
  React.useEffect(() => {
    const from = previousStep.current;
    previousStep.current = step;
    const content = contentRef.current;
    if (!content || from === null || step === null || from === step) return;
    const target =
      step === "answers"
        ? content.querySelector<HTMLElement>("[data-day-edit]")
        : content.querySelector<HTMLElement>(`#${DAY_FIELD_ID}`);
    target?.focus({ preventScroll: true });
  }, [step]);

  return (
    <ContextPanel open={open} onOpenChange={(value) => !value && onStepChange(null)}>
      <ContextPanelAnchor>{children}</ContextPanelAnchor>
      <ContextPanelContent
        ref={contentRef}
        align="start"
        onOpenAutoFocus={(event) => {
          // I dagvalet är dagen hela uppgiften.
          const field = (event.currentTarget as HTMLElement).querySelector<HTMLInputElement>(
            `#${DAY_FIELD_ID}`,
          );
          if (!field) return;
          event.preventDefault();
          field.focus({ preventScroll: true });
        }}
      >
        {showAnswers && plannedDate ? (
          <DayAnswers
            plannedDate={plannedDate}
            responses={responses}
            currentUserId={currentUserId}
            members={members}
            canInteract={canInteract}
            busy={busy}
            onRespond={onRespond}
            onEditDate={onEditDate}
            onRemoveDate={onRemoveDate}
          />
        ) : (
          <DayChange
            placeName={placeName}
            plannedDate={plannedDate}
            date={date}
            onDateChange={onDateChange}
            answered={responses.length}
            busy={busy}
            onBack={step === "change-from-answers" ? () => onStepChange("answers") : undefined}
            onCancel={() => onStepChange(step === "change-from-answers" ? "answers" : null)}
            onSave={onSave}
          />
        )}
      </ContextPanelContent>
    </ContextPanel>
  );
}

function DayAnswers({
  plannedDate,
  responses,
  currentUserId,
  members,
  canInteract,
  busy,
  onRespond,
  onEditDate,
  onRemoveDate,
}: {
  plannedDate: string;
  responses: DayResponse[];
  currentUserId: string;
  members: ReturnType<typeof useStore>["state"]["members"];
  canInteract: boolean;
  busy: string | null;
  onRespond: (response: NextStopDayResponseValue) => void;
  onEditDate: () => void;
  onRemoveDate: () => void;
}) {
  const ownResponse = responses.find((item) => item.memberId === currentUserId)?.response;
  const membersWith = (value: NextStopDayResponseValue) =>
    responses
      .filter((item) => item.response === value)
      .map((item) => members.find((member) => member.id === item.memberId))
      .filter((member): member is NonNullable<typeof member> => Boolean(member));
  const canMembers = membersWith("can");
  const cannotMembers = membersWith("cannot");
  const names = (list: typeof canMembers) =>
    list.map((member) => `${member.avatar ?? ""} ${member.name}`.trim()).join(", ");

  return (
    <>
      <ContextPanelHeader>
        <ContextPanelTitle>{formatNextStopDate(plannedDate, null)}</ContextPanelTitle>
        <ContextPanelDescription>
          Svara om dagen fungerar för dig och se gruppens svar.
        </ContextPanelDescription>
      </ContextPanelHeader>

      <ContextPanelBody className="space-y-5">
        {canInteract ? (
          <section>
            <h3 className="mb-2 text-sm font-medium">Kan du den dagen?</h3>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={ownResponse === "can" ? "secondary" : "outline"}
                className="min-h-16 flex-col gap-1"
                aria-pressed={ownResponse === "can"}
                disabled={busy !== null}
                onClick={() => onRespond("can")}
              >
                {busy === "day-response:can" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                Jag kan
              </Button>
              <Button
                type="button"
                variant="outline"
                className={[
                  "min-h-16 flex-col gap-1",
                  ownResponse === "cannot" ? "border-destructive/60 bg-destructive/10" : "",
                ].join(" ")}
                aria-pressed={ownResponse === "cannot"}
                disabled={busy !== null}
                onClick={() => onRespond("cannot")}
              >
                {busy === "day-response:cannot" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <X className="h-4 w-4" />
                )}
                Jag kan inte
              </Button>
            </div>
          </section>
        ) : null}

        <section>
          <h3 className="text-sm font-medium">Gruppens svar</h3>
          {canMembers.length > 0 || cannotMembers.length > 0 ? (
            <div className="mt-2 space-y-2 rounded-2xl bg-muted/35 p-3">
              {canMembers.length > 0 ? (
                <div className="text-sm leading-relaxed">
                  <span className="font-medium">Kan:</span>{" "}
                  <span className="text-muted-foreground">{names(canMembers)}</span>
                </div>
              ) : null}
              {cannotMembers.length > 0 ? (
                <div className="text-sm leading-relaxed">
                  <span className="font-medium">Kan inte:</span>{" "}
                  <span className="text-muted-foreground">{names(cannotMembers)}</span>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">Ingen har svarat än.</p>
          )}
        </section>
      </ContextPanelBody>

      {canInteract ? (
        <ContextPanelFooter>
          <Button
            type="button"
            variant="outline"
            data-day-edit=""
            disabled={busy !== null}
            onClick={onEditDate}
          >
            <CalendarDays className="h-4 w-4" /> Ändra dag
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={busy !== null}
            onClick={onRemoveDate}
          >
            {busy === "remove-date" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Ta bort dag
          </Button>
        </ContextPanelFooter>
      ) : null}
    </>
  );
}

/** Vad ett datumbyte gör med svaren. Ersätter den tidigare frågan D30. */
function dateChangeConsequence(answered: number, plannedDate: string) {
  const day = formatNextStopDate(plannedDate, null).toLocaleLowerCase("sv-SE");
  if (answered === 0) {
    return `Ingen har svarat på ${day} än. Alla i gruppen får svara på den nya dagen.`;
  }
  const who = answered === 1 ? "1 person har" : `${answered} personer har`;
  return `${who} svarat på ${day}. Byter du dag tas svaren bort, och alla i gruppen får svara på nytt.`;
}

function DayChange({
  placeName,
  plannedDate,
  date,
  onDateChange,
  answered,
  busy,
  onBack,
  onCancel,
  onSave,
}: {
  placeName: string;
  plannedDate: string | null;
  date: string;
  onDateChange: (date: string) => void;
  answered: number;
  busy: string | null;
  onBack?: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const past = Boolean(date) && isPastDateValue(date);
  const canSave = canSaveDate(date, plannedDate) && busy === null;
  const hintId = "next-stop-v2-date-hint";

  return (
    <>
      <ContextPanelHeader
        leading={
          onBack ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-11 shrink-0 rounded-full"
              aria-label="Tillbaka till svaren"
              disabled={busy !== null}
              onClick={onBack}
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
          ) : undefined
        }
      >
        <ContextPanelTitle>{plannedDate ? "Ändra dag" : "Välj dag"}</ContextPanelTitle>
        <ContextPanelDescription>
          {plannedDate ? `Välj en ny dag för ${placeName}.` : "Välj den dag gruppen tänker gå dit."}
        </ContextPanelDescription>
      </ContextPanelHeader>
      <ContextPanelBody className="space-y-4">
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSave) onSave();
          }}
        >
          <Label htmlFor={DAY_FIELD_ID}>Dag</Label>
          <Input
            id={DAY_FIELD_ID}
            type="date"
            min={localDateValue(new Date())}
            value={date}
            aria-invalid={past || undefined}
            aria-describedby={hintId}
            disabled={busy !== null}
            onChange={(event) => onDateChange(event.target.value)}
          />
        </form>
        <p
          id={hintId}
          aria-live="polite"
          className={
            past
              ? "text-sm font-medium text-destructive"
              : "rounded-2xl bg-muted/40 p-3 text-sm leading-relaxed text-muted-foreground"
          }
        >
          {past
            ? "Dagen kan inte ligga i det förflutna."
            : plannedDate
              ? dateChangeConsequence(answered, plannedDate)
              : "Alla i gruppen får sedan svara om dagen fungerar."}
        </p>
      </ContextPanelBody>
      <ContextPanelFooter>
        <Button type="button" variant="ghost" disabled={busy !== null} onClick={onCancel}>
          Avbryt
        </Button>
        <Button type="button" disabled={!canSave} onClick={onSave}>
          {busy === "schedule" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {plannedDate ? "Ändra dag" : "Välj dag"}
        </Button>
      </ContextPanelFooter>
    </>
  );
}
function FocusedActionsMenu({
  commentOptions,
  plannedDate,
  canRemove,
  busy,
  onRegister,
  onEditDate,
  onRemoveDate,
  onWithdraw,
}: {
  commentOptions: React.ReactNode;
  plannedDate: string | null;
  canRemove: boolean;
  busy: string | null;
  onRegister?: () => void;
  onEditDate: () => void;
  onRemoveDate: () => void;
  onWithdraw: () => void;
}) {
  const trigger = React.useRef<HTMLButtonElement>(null);
  const registerOnClose = React.useRef(false);
  const isBusy =
    busy === "schedule" || busy === "remove-date" || Boolean(busy?.startsWith("withdraw:"));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full bg-muted text-muted-foreground hover:bg-secondary"
          aria-label="Fler val för nästa ställe"
          disabled={busy !== null}
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <MoreHorizontal className="h-4 w-4" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (!registerOnClose.current) return;
          registerOnClose.current = false;
          // Flödesskalet minns det fokuserade elementet när det öppnas.
          // Menyvalet försvinner, men knappen finns kvar efter avbruten registrering.
          event.preventDefault();
          trigger.current?.focus({ preventScroll: true });
          onRegister?.();
        }}
      >
        {plannedDate ? (
          <>
            <DropdownMenuItem onSelect={onEditDate}>
              <CalendarDays className="h-4 w-4" /> Ändra dag
            </DropdownMenuItem>
            {onRegister ? (
              <DropdownMenuItem
                onSelect={() => {
                  registerOnClose.current = true;
                }}
              >
                <Check /> Registrera besök
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={onRemoveDate}>Ta bort dag</DropdownMenuItem>
          </>
        ) : null}
        {commentOptions}
        {canRemove ? (
          <DropdownMenuItem onSelect={onWithdraw}>Ta bort förslag</DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ProposalMenu({
  commentOptions,
  placeName,
  busy,
  onWithdraw,
}: {
  commentOptions: React.ReactNode;
  placeName: string;
  busy: boolean;
  onWithdraw?: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full bg-muted text-muted-foreground hover:bg-secondary"
          aria-label={`Fler val för ${placeName}`}
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <MoreHorizontal className="h-4 w-4" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {commentOptions}
        {onWithdraw ? (
          <DropdownMenuItem onSelect={onWithdraw}>Ta bort förslag</DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SwitchDialog({
  proposal,
  currentPlace,
  plannedDate,
  getPlace,
  busy,
  onClose,
  onConfirm,
}: {
  proposal: NextStopPlaceProposal | null;
  currentPlace: Place;
  plannedDate: string | null;
  getPlace: (placeId: string) => Place | undefined;
  busy: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const target = proposal ? getPlace(proposal.placeId) : undefined;
  const day = plannedDate ? formatNextStopDate(plannedDate, null) : null;
  return (
    <AlertDialog
      open={Boolean(proposal)}
      onOpenChange={(open) => !open && busy === null && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {target ? `Göra ${target.name} till nästa ställe?` : "Göra det här till nästa ställe?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {target
              ? `${currentPlace.name} ligger kvar bland förslagen.${day ? ` ${day} och gruppens svar följer med.` : ""}`
              : "Det nuvarande stället ligger kvar bland förslagen."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy !== null}>Avbryt</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy !== null}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {proposal && busy === `select:${proposal.id}` ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : null}
            Gör till nästa ställe
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
