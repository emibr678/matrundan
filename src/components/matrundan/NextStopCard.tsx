import * as React from "react";
import { Link, useRouter } from "@tanstack/react-router";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  CornerDownRight,
  ChevronRight,
  Loader2,
  MapPin,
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
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
    setSchedule,
    setDayResponse,
  } = useNextStopV2();
  const [scheduleOpen, setScheduleOpen] = React.useState(false);
  const [dateChangeConfirmOpen, setDateChangeConfirmOpen] = React.useState(false);
  const [planningOpen, setPlanningOpen] = React.useState(false);
  const [date, setDate] = React.useState(defaultNextStopDateValue);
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

  function openSchedule() {
    setDate(plannedDate ?? defaultNextStopDateValue());
    setScheduleOpen(true);
  }

  function editScheduleFromSheet() {
    setPlanningOpen(false);
    openSchedule();
  }

  async function persistSchedule(nextDate: string, success: string) {
    await run(
      "schedule",
      async () => {
        await setSchedule(nextDate);
        setScheduleOpen(false);
        setDateChangeConfirmOpen(false);
      },
      success,
    );
  }

  async function saveSchedule() {
    if (!date) {
      toast.error("Välj en dag.");
      return;
    }
    if (isPastDateValue(date)) {
      toast.error("Dagen kan inte ligga i det förflutna.");
      return;
    }

    if (!plannedDate) {
      await persistSchedule(date, "Dagen är vald.");
      return;
    }

    if (date === plannedDate) {
      setScheduleOpen(false);
      return;
    }

    setScheduleOpen(false);
    setDateChangeConfirmOpen(true);
  }

  async function confirmDateChange() {
    await persistSchedule(date, "Dagen är ändrad.");
  }

  async function removeDate() {
    await run(
      "remove-date",
      async () => {
        await setSchedule(null);
        setScheduleOpen(false);
        setPlanningOpen(false);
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

  if (passed && plannedDate && focusedItem) {
    return (
      <section>
        <NextStopHeading queuedCount={otherProposals.length} />
        <Card className="overflow-hidden rounded-3xl border-border/70 bg-card p-0 shadow-sm">
          <FocusedPlaceHero item={focusedItem} />
          <div className="border-t border-border/60 p-3">
            <h2 className="font-display text-xl font-semibold">Blev det av?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatNextStopDate(plannedDate, null)} var dagen ni hade tänkt gå hit.
            </p>
            <div className="mt-4 grid gap-2">
              <Button
                type="button"
                className="min-h-12"
                onClick={() => onRegisterVisit(focusedItem.place.id)}
                disabled={!canWrite}
              >
                <Check className="h-4 w-4" /> Registrera besöket
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => void clearPassedDate()}
                disabled={!canInteract || busy !== null}
              >
                {busy === "passed" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Det blev inte av
              </Button>
            </div>
          </div>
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
                  <Card className="h-full min-h-[16rem] overflow-hidden rounded-3xl border-border/70 bg-card p-0 shadow-sm">
                    <div className="relative">
                      <FocusedPlaceHero item={focusedItem} />
                      {showFocusedActions ? (
                        <div data-arrive="fade" className="absolute right-3 top-3">
                          <FocusedActionsMenu
                            plannedDate={plannedDate}
                            canRemove={canRemoveFocused}
                            busy={busy}
                            onEditDate={openSchedule}
                            onRemoveDate={() => void removeDate()}
                            onWithdraw={() => withdrawProposal(focusedItem)}
                          />
                        </div>
                      ) : null}
                    </div>

                    <div data-arrive="fade">
                      <DayRow
                        plannedDate={plannedDate}
                        dayResponses={dayResponses}
                        currentUserId={state.currentUserId}
                        canInteract={canInteract}
                        onOpenPlanning={() => setPlanningOpen(true)}
                        onAddDate={openSchedule}
                      />
                    </div>

                    {canWrite ? (
                      <div data-arrive="fade" className="border-t border-border/60 p-3">
                        <Button
                          type="button"
                          onClick={() => onRegisterVisit(focusedItem.place.id)}
                          className="h-12 w-full bg-[color-mix(in_srgb,var(--primary)_85%,black)] text-base hover:bg-[color-mix(in_srgb,var(--primary)_78%,black)] dark:bg-primary dark:hover:bg-primary/90"
                          size="lg"
                        >
                          <Check className="h-4 w-4" /> Registrera besök
                        </Button>
                      </div>
                    ) : null}
                  </Card>
                ) : (
                  <AlternativeProposalCard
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

      <DayPlanningSheet
        open={planningOpen && Boolean(plannedDate)}
        onOpenChange={setPlanningOpen}
        plannedDate={plannedDate}
        responses={dayResponses}
        currentUserId={state.currentUserId}
        members={state.members}
        canInteract={canInteract}
        busy={busy}
        onRespond={(response) => void respondToDay(response)}
        onEditDate={editScheduleFromSheet}
        onRemoveDate={() => void removeDate()}
      />
      <ScheduleDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        plannedDate={plannedDate}
        date={date}
        onDateChange={setDate}
        busy={busy}
        onSave={() => void saveSchedule()}
        onRemove={() => void removeDate()}
      />
      <DateChangeConfirmDialog
        open={dateChangeConfirmOpen && Boolean(plannedDate)}
        plannedDate={plannedDate}
        nextDate={date}
        busy={busy}
        onClose={() => setDateChangeConfirmOpen(false)}
        onConfirm={() => void confirmDateChange()}
      />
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

function FocusedPlaceHero({ item }: { item: ProposalItem }) {
  const { state } = useStore();
  return (
    <div
      data-next-stop-proposal="selected"
      data-next-stop-place-id={item.place.id}
      className="relative bg-gradient-to-br from-[color-mix(in_srgb,var(--primary)_85%,black)] to-[color-mix(in_srgb,var(--primary)_79%,black)] dark:from-primary dark:to-primary px-4 py-3 text-primary-foreground"
    >
      <span
        data-arrive="veil"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(color-mix(in_oklab,var(--mustard)_18%,var(--card)),var(--card))] opacity-0"
      />
      <div className="relative pr-9">
        <div data-arrive="fade" className="mb-2 flex min-h-6 flex-wrap items-center gap-2 text-xs">
          <span className="sr-only">Nästa ställe</span>
          <span>{CATEGORY_LABEL[item.place.category]}</span>
          {item.place.permanentlyClosed ? <ClosedBadge /> : null}
        </div>
        <Link
          to="/matstallen/$placeId"
          params={{ placeId: item.place.id }}
          className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-start gap-3 rounded-xl hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
          aria-label={`Öppna ${item.place.name}`}
        >
          <PlacePlate symbol={resolvePlaceSymbol(item.place)} />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1">
              <h2
                data-arrive="name"
                className="min-w-0 font-display text-2xl font-semibold leading-tight [overflow-wrap:anywhere] sm:text-3xl"
              >
                {item.place.name}
              </h2>
              <ChevronRight
                data-arrive="fade"
                className="h-4 w-4 shrink-0 opacity-70"
                aria-hidden="true"
              />
            </div>
            <div data-arrive="fade" className="mt-1 flex min-w-0 items-center gap-1 text-sm">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {item.place.address}, {item.place.city}
              </span>
            </div>
          </div>
        </Link>
        <div data-arrive="fade" className="mt-2 pl-16 text-xs">
          {proposerLabel(item.proposal, state)}
        </div>
      </div>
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

function DayRow({
  plannedDate,
  dayResponses,
  currentUserId,
  canInteract,
  onOpenPlanning,
  onAddDate,
}: {
  plannedDate: string | null;
  dayResponses: DayResponse[];
  currentUserId: string;
  canInteract: boolean;
  onOpenPlanning: () => void;
  onAddDate: () => void;
}) {
  if (!plannedDate) {
    if (!canInteract) return null;
    return (
      <button
        type="button"
        className="flex min-h-14 w-full items-center gap-3 border-t border-border/60 px-4 py-2.5 text-left transition-colors hover:bg-muted/30"
        onClick={onAddDate}
      >
        <CalendarDays className="h-5 w-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 text-sm text-muted-foreground">Ingen dag vald</span>
        <span className="text-sm font-medium text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary">
          Välj dag
        </span>
      </button>
    );
  }

  const own = ownDayResponseSummary(dayResponses, currentUserId);
  return (
    <button
      type="button"
      className="flex min-h-20 w-full items-center gap-3 border-t border-border/60 px-4 py-2.5 text-left transition-colors hover:bg-muted/30"
      onClick={onOpenPlanning}
      aria-label={`Öppna dagsvaren för ${formatNextStopDate(plannedDate, null)}. ${own.text}`}
    >
      <CalendarDays className="h-5 w-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">
          {formatNextStopDate(plannedDate, null)}
        </span>
        <span
          className={`mt-0.5 block text-xs ${own.answered ? "text-muted-foreground" : "font-medium text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary"}`}
        >
          {own.text}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
          {dayResponseSummary(dayResponses)}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

function AlternativeProposalCard({
  item,
  previousPlaceName,
  canInteract,
  busy,
  onSwitch,
  onWithdraw,
}: {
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
      data-next-stop-proposal="alternative"
      data-next-stop-place-id={item.place.id}
      className="flex h-full min-h-[16rem] flex-col overflow-hidden rounded-3xl border-primary/15 bg-card p-0 shadow-sm"
    >
      <div className="relative bg-gradient-to-br from-primary/20 via-secondary/55 to-card px-4 py-3">
        <div className="pr-9">
          <div className="mb-2 flex min-h-6 flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-primary/12 px-2 py-1 font-medium text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary">
              Förslag
            </span>
            <span className="text-muted-foreground">{CATEGORY_LABEL[item.place.category]}</span>
            {item.place.permanentlyClosed ? <ClosedBadge /> : null}
          </div>
          <Link
            to="/matstallen/$placeId"
            params={{ placeId: item.place.id }}
            className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-start gap-3 rounded-xl outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Öppna ${item.place.name}`}
          >
            <PlacePlate symbol={resolvePlaceSymbol(item.place)} />
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-1">
                <h2 className="min-w-0 font-display text-2xl font-semibold leading-tight [overflow-wrap:anywhere] sm:text-3xl">
                  {item.place.name}
                </h2>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
              <div className="mt-1 flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {item.place.address}, {item.place.city}
                </span>
              </div>
            </div>
          </Link>
          <div className="mt-2 pl-16 text-xs text-muted-foreground">
            {proposerLabel(item.proposal, state)}
          </div>
        </div>
        {canRemove ? (
          <div className="absolute right-3 top-3">
            <ProposalMenu
              placeName={item.place.name}
              busy={busy === `withdraw:${item.proposal.id}`}
              onWithdraw={onWithdraw}
            />
          </div>
        ) : null}
      </div>

      <div className="flex min-h-20 flex-1 items-center gap-3 border-t border-primary/10 bg-primary/[0.045] px-5 py-3.5">
        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"
          aria-hidden="true"
        >
          <CornerDownRight className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium [overflow-wrap:anywhere]">
            Efter {previousPlaceName}
          </span>
        </span>
      </div>

      {canInteract ? (
        <div className="border-t border-border/60 p-3">
          <Button
            type="button"
            className="h-12 w-full bg-[color-mix(in_srgb,var(--primary)_85%,black)] text-base hover:bg-[color-mix(in_srgb,var(--primary)_78%,black)] dark:bg-primary dark:hover:bg-primary/90"
            size="lg"
            onClick={onSwitch}
            disabled={busy !== null}
          >
            Gör till nästa ställe
          </Button>
        </div>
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

function DayPlanningSheet({
  open,
  onOpenChange,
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
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plannedDate: string | null;
  responses: DayResponse[];
  currentUserId: string;
  members: ReturnType<typeof useStore>["state"]["members"];
  canInteract: boolean;
  busy: string | null;
  onRespond: (response: NextStopDayResponseValue) => void;
  onEditDate: () => void;
  onRemoveDate: () => void;
}) {
  if (!plannedDate) return null;
  const ownResponse = responses.find((item) => item.memberId === currentUserId)?.response;
  const canMembers = responses
    .filter((item) => item.response === "can")
    .map((item) => members.find((member) => member.id === item.memberId))
    .filter((member): member is NonNullable<typeof member> => Boolean(member));
  const cannotMembers = responses
    .filter((item) => item.response === "cannot")
    .map((item) => members.find((member) => member.id === item.memberId))
    .filter((member): member is NonNullable<typeof member> => Boolean(member));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>{formatNextStopDate(plannedDate, null)}</SheetTitle>
          <SheetDescription>Svara om dagen fungerar för dig och se gruppens svar.</SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-5">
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
                    <span className="text-muted-foreground">
                      {canMembers
                        .map((member) => `${member.avatar ?? ""} ${member.name}`.trim())
                        .join(", ")}
                    </span>
                  </div>
                ) : null}
                {cannotMembers.length > 0 ? (
                  <div className="text-sm leading-relaxed">
                    <span className="font-medium">Kan inte:</span>{" "}
                    <span className="text-muted-foreground">
                      {cannotMembers
                        .map((member) => `${member.avatar ?? ""} ${member.name}`.trim())
                        .join(", ")}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Ingen har svarat än.</p>
            )}
          </section>
        </SheetBody>

        {canInteract ? (
          <SheetFooter>
            <Button type="button" variant="outline" disabled={busy !== null} onClick={onEditDate}>
              <CalendarDays className="h-4 w-4" /> Ändra dag
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={busy !== null}
              onClick={onRemoveDate}
            >
              Ta bort dag
            </Button>
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function FocusedActionsMenu({
  plannedDate,
  canRemove,
  busy,
  onEditDate,
  onRemoveDate,
  onWithdraw,
}: {
  plannedDate: string | null;
  canRemove: boolean;
  busy: string | null;
  onEditDate: () => void;
  onRemoveDate: () => void;
  onWithdraw: () => void;
}) {
  const isBusy =
    busy === "schedule" || busy === "remove-date" || Boolean(busy?.startsWith("withdraw:"));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full bg-black/10 text-primary-foreground hover:bg-black/20 hover:text-primary-foreground"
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
      <DropdownMenuContent align="end">
        {plannedDate ? (
          <>
            <DropdownMenuItem onSelect={onEditDate}>
              <CalendarDays className="h-4 w-4" /> Ändra dag
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onRemoveDate}>Ta bort dag</DropdownMenuItem>
          </>
        ) : null}
        {canRemove ? (
          <DropdownMenuItem onSelect={onWithdraw}>Ta bort förslag</DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ProposalMenu({
  placeName,
  busy,
  onWithdraw,
}: {
  placeName: string;
  busy: boolean;
  onWithdraw: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full bg-background/55 text-muted-foreground hover:bg-background/80"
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
        <DropdownMenuItem onSelect={onWithdraw}>Ta bort förslag</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ScheduleDialog({
  open,
  onOpenChange,
  plannedDate,
  date,
  onDateChange,
  busy,
  onSave,
  onRemove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plannedDate: string | null;
  date: string;
  onDateChange: (date: string) => void;
  busy: string | null;
  onSave: () => void;
  onRemove: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md"
        onOpenAutoFocus={(event) => {
          // Dagen är hela uppgiften (Issue #578).
          const field = (event.currentTarget as HTMLElement).querySelector<HTMLInputElement>(
            "#next-stop-v2-date",
          );
          if (!field) return;
          event.preventDefault();
          field.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{plannedDate ? "Ändra dag" : "Välj dag"}</DialogTitle>
          <DialogDescription>
            {plannedDate
              ? "Välj en ny dag. Alla i gruppen får svara på nytt om du ändrar den."
              : "Välj den dag gruppen tänker gå dit."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="grid gap-2">
            <Label htmlFor="next-stop-v2-date">Dag</Label>
            <Input
              id="next-stop-v2-date"
              type="date"
              min={localDateValue(new Date())}
              value={date}
              onChange={(event) => onDateChange(event.target.value)}
            />
          </div>
        </DialogBody>
        <DialogFooter>
          {plannedDate ? (
            <Button
              type="button"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={busy !== null}
              onClick={onRemove}
            >
              Ta bort dag
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Avbryt
          </Button>
          <Button type="button" disabled={busy !== null} onClick={onSave}>
            {busy === "schedule" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {plannedDate ? "Fortsätt" : "Välj dag"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DateChangeConfirmDialog({
  open,
  plannedDate,
  nextDate,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  plannedDate: string | null;
  nextDate: string;
  busy: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!plannedDate || !nextDate) return null;

  const nextDay = formatNextStopDate(nextDate, null).toLocaleLowerCase("sv-SE");
  const currentDay = formatNextStopDate(plannedDate, null);

  return (
    <AlertDialog open={open} onOpenChange={(value) => !value && busy === null && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{`Ändra till ${nextDay}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {currentDay} ersätts. Alla i gruppen får svara på nytt.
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
            {busy === "schedule" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Ändra dag
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
