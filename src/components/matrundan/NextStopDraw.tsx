import * as React from "react";
import { flushSync } from "react-dom";
import { Link, useRouter } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ConciergeBell,
  Loader2,
  Shuffle,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ClocheStage, type ClocheStageHandle } from "@/components/matrundan/ClocheStage";
import {
  captureDeparture,
  prefersReducedMotion,
  type DrawDeparture,
} from "@/components/matrundan/next-stop-arrival";
import { OccasionGuideContent } from "@/components/matrundan/OccasionPicker";
import { MemberAvatar } from "@/components/matrundan/MemberAvatar";
import { NextStopHeading } from "@/components/matrundan/NextStopHeading";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  activeDrawFilterCount,
  DRAW_MODES,
  DRAW_MODE_LABEL,
  drawCandidates,
  drawKey,
  drawNext,
  drawPool,
  drawPoolSummary,
  effectiveDrawMode,
  EMPTY_DRAW_FILTER,
  EMPTY_DRAW_SESSION,
  forgetDrawSession,
  keepDrawSession,
  keptDrawSession,
  missingOccasionCount,
  modeCount,
  occasionCount,
  readSeenPlaces,
  relativeMoment,
  rememberInHistory,
  toggleDrawOccasion,
  writeSeenPlaces,
  type DrawCandidate,
  type DrawEntry,
  type DrawFilter,
  type DrawSession,
} from "@/lib/matrundan/next-stop-draw";
import { resolvePlaceSymbol } from "@/lib/matrundan/place-symbol";
import { compactPersonName } from "@/lib/matrundan/recent-visits";
import { useStore } from "@/lib/matrundan/store";
import {
  CATEGORY_LABEL,
  OCCASION_LABEL,
  OCCASION_VALUES,
  type AppState,
  type Place,
} from "@/lib/matrundan/types";
import { cn } from "@/lib/utils";

const accentText = "text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary";
const primaryAction =
  "bg-[color-mix(in_srgb,var(--primary)_85%,black)] hover:bg-[color-mix(in_srgb,var(--primary)_78%,black)] dark:bg-primary dark:hover:bg-primary/90";

const actionSize = "h-12 min-w-0 px-2.5 text-[15px] min-[400px]:px-3 min-[400px]:text-base";

/**
 * Valknappen hamnar där man nyss tryckte för att slumpa. Ett otåligt
 * extra tryck ska inte nå hela gruppen.
 */
const CHOOSE_GUARD_MS = 500;

/** Den första skallran visas en gång per öppnad app, inte varje gång Hem öppnas. */
let hasNudged = false;

function sameFilter(left: DrawFilter, right: DrawFilter): boolean {
  return left.mode === right.mode && left.occasions.join() === right.occasions.join();
}

/** Slumpar ett förslag som bara du ser tills du väljer det (Issue #602). */
export function NextStopDraw({
  activePlaces,
  proposedPlaceIds,
  queue = false,
  choosing,
  onChoose,
}: {
  activePlaces: Place[];
  /** Ställen som redan står i planeringen. */
  proposedPlaceIds?: ReadonlySet<string>;
  /** Gruppen har redan ett nästa ställe, så valet blir ett förslag. */
  queue?: boolean;
  /** Valet sparas just nu. */
  choosing: boolean;
  /**
   * `restore` lägger tillbaka förslaget om valet ångras. `departure` är var
   * tallriken stod, eller null när rörelser är avstängda.
   */
  onChoose: (place: Place, restore: () => void, departure: DrawDeparture | null) => void;
}) {
  const { state } = useStore();
  const userId = state.currentUserId;
  const groupId = state.group.id;
  const router = useRouter();
  const keepKey = () =>
    drawKey(userId, groupId, router.state.location.state.__TSR_key, queue ? "queue" : "home");
  const [session, setSession] = React.useState<DrawSession>(
    () => keptDrawSession(keepKey()) ?? EMPTY_DRAW_SESSION,
  );
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [animating, setAnimating] = React.useState(false);
  /** Det som ligger under kupan medan den rör sig, innan det är avslöjat. */
  const [hiddenDish, setHiddenDish] = React.useState<Place | null>(null);
  const [drawingFilter, setDrawingFilter] = React.useState<DrawFilter | null>(null);
  /** Det valda stället ligger kvar i arket medan det stängs. */
  const [pickedPlaceId, setPickedPlaceId] = React.useState<string | null>(null);
  const [announcement, setAnnouncement] = React.useState("");
  const stageRef = React.useRef<ClocheStageHandle>(null);
  const mountedRef = React.useRef(true);
  const drawsRef = React.useRef(0);
  const revealedAtRef = React.useRef(0);
  /** Kupan lyfts bort efter ett val. Andra tryck väntar under tiden. */
  const servingRef = React.useRef(false);
  const nameRef = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    mountedRef.current = true;
    forgetDrawSession();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const candidates = React.useMemo(() => {
    const proposed = new Set(proposedPlaceIds);
    if (pickedPlaceId) proposed.delete(pickedPlaceId);
    return drawCandidates(activePlaces, state.visits, proposed);
  }, [activePlaces, pickedPlaceId, proposedPlaceIds, state.visits]);
  const { filter } = session;
  const pool = drawPool(candidates, filter);
  // Ett förslag som har tagits bort, stängts eller besökts under tiden visas inte.
  const current = pool.find((item) => item.place.id === session.current?.placeId) ?? null;
  const history = session.history.filter((entry) =>
    drawPool(candidates, entry.filter).some((item) => item.place.id === entry.placeId),
  );
  // Slumpar man från arket syns de nya valen redan medan kupan rör sig.
  const visibleFilter = drawingFilter ?? filter;
  const visiblePool = drawingFilter ? drawPool(candidates, drawingFilter) : pool;
  const activeCount = activeDrawFilterCount(candidates, visibleFilter);
  const hasTypes = candidates.some((item) => item.place.occasions.length > 0);
  const hasBothKinds =
    candidates.some((item) => item.visited) && candidates.some((item) => !item.visited);
  const onlyShown = current !== null && pool.length === 1 && pool[0] === current;

  React.useEffect(() => {
    if (hasNudged || current || prefersReducedMotion()) return;
    const timer = window.setTimeout(() => {
      hasNudged = true;
      stageRef.current?.nudge();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [current]);

  /** Spelar en rörelse och ritar sedan slutläget innan animationen släpps. */
  async function animate(motion: (stage: ClocheStageHandle) => Promise<void>, done: () => void) {
    const stage = stageRef.current;
    if (stage && !prefersReducedMotion()) {
      setAnimating(true);
      await motion(stage);
      if (!mountedRef.current) return;
    }
    flushSync(() => {
      done();
      setHiddenDish(null);
      setDrawingFilter(null);
      setAnimating(false);
    });
    stage?.settle();
  }

  function draw(nextFilter = filter) {
    if (servingRef.current) return;
    if (animating) {
      stageRef.current?.skip();
      return;
    }
    const nextPool = drawPool(candidates, nextFilter);
    const seen = readSeenPlaces(userId, groupId);
    const result = drawNext(
      nextPool.map((item) => item.place.id),
      seen,
      // Efter en omladdning är det senast visade också det som inte ska komma igen direkt.
      current?.place.id ?? seen.at(-1) ?? null,
    );
    const picked = nextPool.find((item) => item.place.id === result?.placeId)?.place;
    if (!result || !picked) return;
    // Sparas före rörelsen, så att en avbruten slumpning inte tappar bort något.
    writeSeenPlaces(userId, groupId, result.seen);
    drawsRef.current += 1;
    const pace = drawsRef.current === 1 ? 1 : drawsRef.current === 2 ? 0.6 : 0.3;
    const wasOpen = current !== null;
    let swap: number | undefined;
    setDrawingFilter(nextFilter);
    void animate(
      async (stage) => {
        // Den gamla rätten syns tills den dras undan. Bytet sker under kupan.
        if (!wasOpen) flushSync(() => setHiddenDish(picked));
        else swap = window.setTimeout(() => setHiddenDish(picked), 180);
        await stage.reveal({ wasOpen, quick: nextPool.length === 1, pace });
      },
      () => {
        window.clearTimeout(swap);
        revealedAtRef.current = performance.now();
        setSession({
          filter: nextFilter,
          current: { placeId: picked.id, filter: nextFilter },
          history: rememberInHistory(history, current ? session.current : null),
        });
        setAnnouncement(`${picked.name}. ${placeMeta(picked)}`);
        if (result.restarted && wasOpen) {
          toast.info(
            nextPool.length === 2
              ? "Du har sett båda. Nu börjar det om."
              : `Du har sett alla ${nextPool.length}. Nu börjar det om.`,
          );
        }
      },
    );
  }

  // Gick valet inte att spara ligger förslaget kvar, och då kommer kupan tillbaka.
  React.useEffect(() => {
    if (!choosing) stageRef.current?.settle();
  }, [choosing]);

  async function choose(place: Place) {
    if (
      animating ||
      servingRef.current ||
      performance.now() - revealedAtRef.current < CHOOSE_GUARD_MS
    )
      return;
    const key = keepKey();
    const stage = stageRef.current;
    setPickedPlaceId(place.id);
    if (stage && !prefersReducedMotion()) {
      servingRef.current = true;
      await stage.serve();
      servingRef.current = false;
      if (!mountedRef.current) return;
    }
    onChoose(
      place,
      () => keepDrawSession(key, session),
      captureDeparture(stage?.element() ?? null, nameRef.current),
    );
  }

  function goBack() {
    const previous = history.at(-1);
    if (!previous || animating || servingRef.current) return;
    setSession({ filter: previous.filter, current: previous, history: history.slice(0, -1) });
    const place = candidates.find((item) => item.place.id === previous.placeId)?.place;
    if (place) setAnnouncement(`${place.name}. ${placeMeta(place)}`);
  }

  /** Förslaget och valen hör ihop. Passar stället inte längre läggs kupan på. */
  function settleFilter(nextFilter: DrawFilter) {
    if (!session.current || !current) {
      setSession({ ...session, filter: nextFilter, current: null });
      return;
    }
    if (drawPool(candidates, nextFilter).includes(current)) {
      setSession({
        ...session,
        filter: nextFilter,
        current: { ...session.current, filter: nextFilter },
      });
      return;
    }
    const entry = session.current;
    void animate(
      (stage) => stage.cover(),
      () => {
        setSession({
          filter: nextFilter,
          current: null,
          history: rememberInHistory(history, entry),
        });
        setAnnouncement(drawPoolSummary(candidates, nextFilter));
      },
    );
  }

  const primary = !current
    ? pool.length === 0
      ? activeCount > 0
        ? { label: "Rensa filter", icon: X, run: () => settleFilter(EMPTY_DRAW_FILTER) }
        : null
      : pool.length === 1
        ? { label: "Visa stället", icon: ConciergeBell, run: () => draw() }
        : { label: "Slumpa ställe", icon: Shuffle, run: () => draw() }
    : onlyShown
      ? activeCount > 0
        ? {
            label: "Rensa filter",
            icon: X,
            run: () => settleFilter(EMPTY_DRAW_FILTER),
          }
        : null
      : { label: "Slumpa igen", icon: Shuffle, run: () => draw() };

  const content = (
    <>
      <div className="mx-auto max-w-md">
        <div className="relative flex flex-col items-center text-center">
          {history.length > 0 ? (
            <button
              type="button"
              onClick={goBack}
              className="absolute -left-2 -top-2 z-10 inline-flex min-h-11 items-center gap-0.5 rounded-xl px-2 text-[13px] font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Visa förra stället"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> Förra
            </button>
          ) : null}
          {hasTypes || hasBothKinds ? (
            <DrawFilterSheet
              open={filterOpen}
              onOpenChange={setFilterOpen}
              candidates={candidates}
              filter={filter}
              activeCount={activeCount}
              hasTypes={hasTypes}
              hasBothKinds={hasBothKinds}
              shownPlaceId={current?.place.id ?? null}
              disabled={animating}
              onDone={settleFilter}
              onDraw={(nextFilter) => draw(nextFilter)}
            />
          ) : null}
          <ClocheStage
            ref={stageRef}
            symbols={visiblePool.map((item) => resolvePlaceSymbol(item.place))}
            dish={
              hiddenDish
                ? resolvePlaceSymbol(hiddenDish)
                : current
                  ? resolvePlaceSymbol(current.place)
                  : null
            }
            open={current !== null}
            onPress={
              animating
                ? () => stageRef.current?.skip()
                : !current && pool.length > 0
                  ? () => draw()
                  : undefined
            }
          />
          <div
            className={cn(
              "mt-1.5 flex min-h-[4.75rem] w-full flex-col items-center transition-opacity duration-150 motion-reduce:transition-none",
              animating && current ? "opacity-0" : "opacity-100",
            )}
          >
            {current ? (
              <Suggestion
                candidate={current}
                state={state}
                nameRef={nameRef}
                onOpen={() => keepDrawSession(keepKey(), session)}
              />
            ) : (
              <div className="flex flex-1 flex-col justify-center">
                <h2 className="font-display text-2xl font-semibold leading-tight">
                  {queue ? "Vad vill du föreslå?" : "Vad blir nästa ställe?"}
                </h2>
                <p className="mt-0.5 text-balance text-sm leading-snug text-muted-foreground">
                  {drawPoolSummary(candidates, visibleFilter)}
                </p>
              </div>
            )}
          </div>
        </div>
        <div
          className={cn(
            "mt-2 grid gap-2",
            primary && (current ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-2"),
          )}
        >
          {primary ? (
            <Button
              type="button"
              variant="ghost"
              onClick={primary.run}
              disabled={choosing}
              className={cn(
                actionSize,
                "text-mustard-foreground hover:text-mustard-foreground",
                current
                  ? "bg-[color-mix(in_oklab,var(--mustard)_34%,var(--card))] hover:bg-[color-mix(in_oklab,var(--mustard)_44%,var(--card))]"
                  : "bg-mustard hover:bg-[color-mix(in_oklab,var(--mustard)_90%,black)]",
              )}
            >
              <primary.icon className="h-4 w-4" aria-hidden="true" /> {primary.label}
            </Button>
          ) : null}
          {current ? (
            <Button
              type="button"
              onClick={() => void choose(current.place)}
              disabled={choosing}
              className={cn(actionSize, primaryAction)}
            >
              {choosing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {queue ? "Föreslå för gruppen" : "Gör till nästa ställe"}
            </Button>
          ) : (
            <Button asChild variant="ghost" className={cn(actionSize, accentText)}>
              <Link to="/matstallen" aria-label="Välj själv i Matställen">
                Välj själv <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
      </div>
      <p className="sr-only" role="status">
        {announcement}
      </p>
    </>
  );

  if (queue) return <div data-testid="next-stop-draw">{content}</div>;
  return (
    <section>
      <NextStopHeading note={current ? "Bara du ser det här" : null} />
      <div
        data-testid="next-stop-draw"
        className="rounded-3xl border border-border/70 bg-[linear-gradient(165deg,color-mix(in_oklab,var(--mustard)_20%,var(--card)),var(--card)_72%)] px-3.5 pb-3 pt-3 shadow-sm min-[380px]:px-4"
      >
        {content}
      </div>
    </section>
  );
}

/** Samma kupa när gruppen redan har ett nästa ställe. Valet läggs då sist bland förslagen. */
export function QueueDrawSheet({
  open,
  onOpenChange,
  ...draw
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & Omit<React.ComponentProps<typeof NextStopDraw>, "queue">) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="sm:mx-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Förslag på nästa ställe</SheetTitle>
          <SheetDescription>Gruppen ser inget förrän du föreslår stället.</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <NextStopDraw queue {...draw} />
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

function placeMeta(place: Place): string {
  const kind = place.cuisines.slice(0, 2).join(" · ") || CATEGORY_LABEL[place.category];
  return [kind.charAt(0).toLocaleUpperCase("sv-SE") + kind.slice(1), place.area || place.city]
    .filter(Boolean)
    .join(" · ");
}

/** En rad om varför stället är värt ett besök: senast ni var där, någons ord eller vem som la till det. */
function suggestionReason(candidate: DrawCandidate, state: AppState): React.ReactNode {
  const { place, visited } = candidate;
  if (visited) {
    const latest = state.visits
      .filter((visit) => visit.placeId === place.id)
      .reduce((max, visit) => (visit.date > max ? visit.date : max), "");
    return latest ? `Återbesök, senast ${relativeMoment(latest)}` : "Återbesök";
  }
  // Uppgifter som följt med från en annan grupp ska inte tillskrivas någon här.
  if (place.origin === "shared") return null;
  const note = place.notes?.trim();
  if (note) return <span className="italic">”{note}”</span>;
  const member = state.members.find((item) => item.id === place.addedBy);
  if (!member) return null;
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <MemberAvatar member={member} size={18} />
      <span className="truncate">
        {compactPersonName(member, state.members)} la till det {relativeMoment(place.addedAt)}
      </span>
    </span>
  );
}

function Suggestion({
  candidate,
  state,
  nameRef,
  onOpen,
}: {
  candidate: DrawCandidate;
  state: AppState;
  nameRef: React.Ref<HTMLSpanElement>;
  onOpen: () => void;
}) {
  const { place } = candidate;
  const long = place.name.length > 24;
  const reason = long ? null : suggestionReason(candidate, state);
  return (
    <>
      <Link
        to="/matstallen/$placeId"
        params={{ placeId: place.id }}
        onClick={onOpen}
        className="block max-w-full rounded-xl px-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Öppna ${place.name}`}
      >
        <h2
          className={cn(
            "text-balance font-display font-semibold leading-tight [overflow-wrap:anywhere]",
            long
              ? "line-clamp-2 text-[1.1875rem]"
              : place.name.length > 20
                ? "text-xl min-[380px]:text-[1.375rem]"
                : "text-2xl",
          )}
        >
          <span ref={nameRef}>{place.name}</span>
          <ChevronRight
            className="ml-0.5 inline-block h-4 w-4 align-[-2px] text-muted-foreground"
            aria-hidden="true"
          />
        </h2>
        <p className="truncate text-sm leading-snug text-muted-foreground">{placeMeta(place)}</p>
      </Link>
      {reason ? (
        <div className="mt-0.5 line-clamp-1 max-w-full px-1 text-sm leading-snug">{reason}</div>
      ) : null}
    </>
  );
}

function DrawFilterSheet({
  open,
  onOpenChange,
  candidates,
  filter,
  activeCount,
  hasTypes,
  hasBothKinds,
  shownPlaceId,
  disabled,
  onDone,
  onDraw,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidates: DrawCandidate[];
  filter: DrawFilter;
  activeCount: number;
  hasTypes: boolean;
  hasBothKinds: boolean;
  shownPlaceId: string | null;
  disabled: boolean;
  /** Arket stängs utan att något slumpas. */
  onDone: (filter: DrawFilter) => void;
  onDraw: (filter: DrawFilter) => void;
}) {
  const [draft, setDraft] = React.useState(filter);
  const [guideOpen, setGuideOpen] = React.useState(false);
  const pool = drawPool(candidates, draft);
  const mode = effectiveDrawMode(candidates, draft);
  const missing = missingOccasionCount(candidates, draft);
  const alreadyShown = pool.length === 1 && pool[0].place.id === shownPlaceId;

  function handleOpenChange(next: boolean) {
    // Knappen behåller fokus medan kupan rör sig, men öppnar inget då.
    if (next && disabled) return;
    if (next) {
      setDraft(filter);
      setGuideOpen(false);
    } else if (!sameFilter(draft, filter)) onDone(draft);
    onOpenChange(next);
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-disabled={disabled}
          className={cn(
            "absolute -right-2 -top-2 z-10 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            accentText,
          )}
          aria-label={activeCount > 0 ? `Filter, ${activeCount} valda` : "Filter"}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" /> Filter
          {activeCount > 0 ? (
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[11px] font-medium text-primary-foreground">
              {activeCount}
            </span>
          ) : null}
        </button>
      </SheetTrigger>
      <SheetContent side="bottom" className="sm:mx-auto sm:max-w-lg" aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle>Filter</SheetTitle>
        </SheetHeader>
        <SheetBody className="space-y-5">
          {hasTypes ? (
            <div className="space-y-2">
              <div className="flex min-h-5 items-center text-xs text-muted-foreground">
                <span className="font-medium" id="draw-types">
                  Typ av upplevelse <span className="font-normal">· Välj en eller flera</span>
                </span>
                <button
                  type="button"
                  aria-label="Så fungerar Typ av upplevelse"
                  aria-expanded={guideOpen}
                  aria-controls="draw-types-guide"
                  onClick={() => setGuideOpen((value) => !value)}
                  className="-my-3 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CircleHelp className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {guideOpen ? (
                <div
                  id="draw-types-guide"
                  role="region"
                  aria-label="Så fungerar Typ av upplevelse"
                  className="rounded-xl bg-muted/40 p-3"
                >
                  <OccasionGuideContent
                    showHeading={false}
                    showIntro={false}
                    showConclusion={false}
                  />
                </div>
              ) : null}
              <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="draw-types">
                {OCCASION_VALUES.map((occasion) => {
                  const active = draft.occasions.includes(occasion);
                  return (
                    <button
                      key={occasion}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDraft(toggleDrawOccasion(draft, occasion))}
                      className={cn(
                        "inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-[380px]:px-2.5 min-[380px]:text-[13px]",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground",
                      )}
                    >
                      {OCCASION_LABEL[occasion]}
                      <span className="font-normal tabular-nums opacity-75">
                        {occasionCount(candidates, draft, occasion)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          {hasBothKinds ? (
            <div className="space-y-2">
              <div className="text-xs font-medium text-muted-foreground" id="draw-modes">
                Nytt eller återbesök
              </div>
              <div
                className="grid grid-cols-[1.5fr_1.1fr_.8fr] gap-1 rounded-2xl bg-muted p-1"
                role="group"
                aria-labelledby="draw-modes"
              >
                {DRAW_MODES.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={mode === option}
                    onClick={() => setDraft({ ...draft, mode: option })}
                    className={cn(
                      "flex min-h-11 items-center justify-center gap-1 rounded-xl px-1 text-[13px] font-medium leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      mode === option
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground",
                    )}
                  >
                    {DRAW_MODE_LABEL[option]}
                    <span className="font-normal tabular-nums opacity-75">
                      {modeCount(candidates, draft, option)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {missing > 0 ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {missing === 1
                ? "Ett ställe har ingen typ av upplevelse än och är inte med."
                : `${missing} ställen har ingen typ av upplevelse än och är inte med.`}
            </p>
          ) : null}
        </SheetBody>
        <SheetFooter>
          <Button
            variant="ghost"
            onClick={() => setDraft(EMPTY_DRAW_FILTER)}
            disabled={
              activeDrawFilterCount(candidates, draft) === 0 && draft.occasions.length === 0
            }
          >
            <X className="h-4 w-4" aria-hidden="true" /> Rensa
          </Button>
          {alreadyShown ? (
            <Button onClick={() => handleOpenChange(false)}>Klar</Button>
          ) : (
            <Button
              disabled={pool.length === 0}
              onClick={() => {
                onOpenChange(false);
                onDraw(draft);
              }}
            >
              {pool.length === 0 ? (
                "Inget passar"
              ) : pool.length === 1 ? (
                <>
                  <ConciergeBell className="h-4 w-4" aria-hidden="true" /> Visa stället
                </>
              ) : (
                <>
                  <Shuffle className="h-4 w-4" aria-hidden="true" /> Slumpa bland {pool.length}{" "}
                  ställen
                </>
              )}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
