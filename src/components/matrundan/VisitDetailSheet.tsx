import * as React from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowDown,
  MoreHorizontal,
  Pencil,
  Trash2,
  Undo2,
  UserMinus,
  UserRoundCheck,
  UsersRound,
} from "lucide-react";
import {
  closeFlowLayer,
  dismissLayerAbove,
  useFlowHistory,
} from "@/components/ui/flow-layer-history";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { useStore } from "@/lib/matrundan/store";
import { useSession } from "@/lib/matrundan/session";
import { removeSharedVisitFromGroup } from "@/lib/matrundan/live-sharing";
import { hasCompleteVisitRating } from "@/lib/matrundan/review-model";
import type { Place, Visit } from "@/lib/matrundan/types";
import { formatVisitContext, visitHasScore } from "@/lib/matrundan/visit-context";
import { visitDisplayParticipants } from "@/lib/matrundan/visit-display";
import {
  getVisitPeople,
  possessiveName,
  visitDateHeading,
  visitReviewElementId,
  type VisitPeople,
  type VisitPerson,
} from "@/lib/matrundan/visit-people";
import { smoothUnlessReduced } from "@/lib/motion";
import { AddVisitReviewDialog } from "./AddVisitReviewDialog";
import { GuestMemberLinkDialog } from "./GuestMemberLinkDialog";
import { ShareVisitDialog } from "./ShareVisitDialog";
import { VisitGuestParticipationPrompt } from "./VisitGuestParticipationPrompt";
import { DeclineParticipationDialog, useOwnVisitParticipation } from "./useOwnVisitParticipation";
import { VisitMemoryCard, type VisitCarouselHandle } from "./VisitMemoryCard";
import { VisitPhotoViewer } from "./VisitPhotoViewer";
import { VisitRatingCard } from "./VisitRatingCard";
import { VisitReviewsSection } from "./VisitReviewsSection";
import { canDeleteOriginalVisit, canEditOriginalVisit } from "@/lib/matrundan/visit-permissions";
import { EditVisitDialog } from "./EditVisitDialog";

/** Luft ovanför ett omdöme som sidan scrollar till. */
const REVIEW_TOP_GAP = 12;
/** Så mycket av omdömet måste synas ovanför kanten för att räknas som synligt. */
const REVIEW_VISIBLE_MARGIN = 96;

/** Kortets innehåll. Monteras per besök, så markeringen börjar alltid om. */
function VisitDetailBody({
  visit,
  place,
  visitPeople,
  focusReviewId,
  openOwnReview,
  groupArchived,
  demoReadOnly,
  guestPrompt,
  onShare,
  onChanged,
  onReviewFlowExit,
}: {
  visit: Visit;
  place: Place;
  visitPeople: VisitPeople;
  focusReviewId: string | null;
  openOwnReview: boolean;
  groupArchived: boolean;
  demoReadOnly: boolean;
  guestPrompt: React.ReactNode;
  onShare?: () => void;
  onChanged: () => void | Promise<void>;
  onReviewFlowExit?: () => void;
}) {
  const { state } = useStore();
  const { mode, activeGroupId } = useSession();
  const { people, photos, summary, solo } = visitPeople;
  const [focusedId, setFocusedId] = React.useState<string | null>(null);
  const [reviewBelow, setReviewBelow] = React.useState(false);
  const [viewerIndex, setViewerIndex] = React.useState<number | null>(null);
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const carouselRef = React.useRef<VisitCarouselHandle>(null);
  const openedReviewRef = React.useRef<string | null>(null);
  const closeViewer = React.useCallback(() => setViewerIndex(null), []);

  const scored = visitHasScore(visit);
  const participating =
    (visit.currentUserParticipationStatus ??
      (visit.participantIds.includes(state.currentUserId) ? "participant" : "none")) ===
    "participant";
  const canAddOwn =
    participating &&
    !groupArchived &&
    !demoReadOnly &&
    (mode === "live" ? Boolean(activeGroupId) : true) &&
    (scored
      ? !summary.ownReview || !hasCompleteVisitRating(summary.ownReview)
      : !summary.ownReview);
  const [reviewOpen, setReviewOpen] = React.useState(openOwnReview && canAddOwn);
  const focused = people.find((person) => person.id === focusedId);
  const focusedReviewId = focused?.review?.id ?? null;

  const scrollToReview = React.useCallback((reviewId: string, behavior: ScrollBehavior) => {
    const scroller = scrollerRef.current;
    const element = document.getElementById(visitReviewElementId(reviewId));
    if (!scroller || !element) return null;
    const top =
      element.getBoundingClientRect().top - scroller.getBoundingClientRect().top - REVIEW_TOP_GAP;
    scroller.scrollTo({ top: scroller.scrollTop + top, behavior });
    return element;
  }, []);

  // En länk till ett omdöme öppnar sidan där och markerar personen.
  const linkedPerson = focusReviewId
    ? people.find((person) => person.review?.id === focusReviewId)
    : undefined;
  React.useEffect(() => {
    if (!focusReviewId || !linkedPerson || openedReviewRef.current === focusReviewId) return;
    // Markeras som gjort först när den körts: sidan kan ritas om innan dess.
    const frame = window.requestAnimationFrame(() => {
      openedReviewRef.current = focusReviewId;
      setFocusedId(linkedPerson.id);
      carouselRef.current?.show(linkedPerson.firstPhotoIndex);
      scrollToReview(focusReviewId, "auto");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusReviewId, linkedPerson, scrollToReview]);

  // Vägvisaren visas bara medan den markerades omdöme ligger nedanför skärmen.
  React.useEffect(() => {
    setReviewBelow(false);
    const root = scrollerRef.current;
    const element = focusedReviewId
      ? document.getElementById(visitReviewElementId(focusedReviewId))
      : null;
    if (!root || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        const bottom = entry.rootBounds?.bottom ?? root.getBoundingClientRect().bottom;
        setReviewBelow(!entry.isIntersecting && entry.boundingClientRect.top >= bottom);
      },
      { root, rootMargin: `0px 0px -${REVIEW_VISIBLE_MARGIN}px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [focusedReviewId]);

  function pick(person: VisitPerson) {
    if (person.id === focusedId) {
      setFocusedId(null);
      return;
    }
    setFocusedId(person.id);
    carouselRef.current?.show(person.firstPhotoIndex);
  }

  function swipe(index: number) {
    const owner = people.find((person) => person.id === photos[index]?.uploadedBy);
    setFocusedId(owner?.id ?? null);
  }

  // Flödet ligger kvar tills allt är sparat, även när omdömet hunnit dyka upp
  // på besöket medan bilderna fortfarande laddas upp.
  const addOwn =
    canAddOwn || reviewOpen ? (
      <AddVisitReviewDialog
        visitId={visit.id}
        place={place}
        placeName={place.name}
        scoreless={!scored}
        isTakeaway={visit.isTakeaway === true}
        placeOccasions={place.occasions ?? []}
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        onSaved={onChanged}
        onExit={onReviewFlowExit}
      />
    ) : null;
  const signpost = focused
    ? focused.own
      ? scored
        ? "Ditt omdöme"
        : "Din kommentar"
      : `${possessiveName(focused.name)} ${scored ? "omdöme" : "kommentar"}`
    : "";

  return (
    <>
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollerRef}
          data-visit-scroller
          className="h-full space-y-3 overflow-x-hidden overflow-y-auto px-4 pt-1 pb-6"
        >
          <VisitMemoryCard
            ref={carouselRef}
            placeId={place.id}
            placeName={place.name}
            line={`${visitDateHeading(visit.date)} · ${formatVisitContext(visit)}`}
            badges={<VisitBadges visit={visit} />}
            photos={photos}
            people={people}
            externalCount={visit.externalParticipantCount ?? 0}
            solo={solo}
            focusedId={focusedId}
            ownTurn={canAddOwn && scored}
            onPick={pick}
            onAddOwn={() => setReviewOpen(true)}
            onSwipe={swipe}
            onOpenPhoto={setViewerIndex}
          />
          {guestPrompt}
          {scored && visit.overall > 0 ? (
            <VisitRatingCard
              visit={visit}
              people={people}
              reviewCount={summary.reviewCount}
              solo={solo}
              focusedId={focusedId}
            />
          ) : null}
          <VisitReviewsSection
            visit={visit}
            visitPeople={visitPeople}
            placeName={place.name}
            groupArchived={groupArchived}
            demoReadOnly={demoReadOnly}
            focusedId={focusedId}
            openedReviewId={focusReviewId}
            onOpenPhoto={setViewerIndex}
            onShare={onShare}
            addOwn={scored ? null : addOwn}
            onChanged={onChanged}
          />
        </div>
        {reviewBelow && focusedReviewId ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-4 pb-1.5">
            <Button
              type="button"
              variant="ghost"
              className="pointer-events-auto min-h-11 max-w-full rounded-full p-0 hover:bg-transparent"
              onClick={() =>
                scrollToReview(focusedReviewId, smoothUnlessReduced())?.focus({
                  preventScroll: true,
                })
              }
            >
              {/* Pillret är lägre än tryckytan, så att det täcker så lite som möjligt. */}
              <span className="flex h-9 min-w-0 items-center gap-1.5 rounded-full border border-primary/40 bg-card px-3.5 text-sm font-semibold text-primary shadow-md">
                <span className="min-w-0 truncate">{signpost}</span>
                <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              </span>
            </Button>
          </div>
        ) : null}
      </div>
      {scored && addOwn ? (
        <div className="shrink-0 border-t border-border/70 bg-background px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {addOwn}
        </div>
      ) : null}
      <VisitPhotoViewer
        visit={visit}
        photos={photos}
        people={people}
        openIndex={viewerIndex}
        onClose={closeViewer}
      />
    </>
  );
}

function VisitBadges({ visit }: { visit: Visit }) {
  const labels = [
    visit.linkType === "shared" ? "Delat besök" : null,
    visit.countsForProgression === false ? "Påverkar inte nivåer" : null,
  ].filter((label): label is string => label != null);
  if (labels.length === 0) return null;
  return (
    <span className="mt-2 flex flex-wrap gap-1.5">
      {labels.map((label) => (
        <span
          key={label}
          className="rounded-full bg-background/70 px-2.5 py-0.5 text-xs font-medium text-foreground/80"
        >
          {label}
        </span>
      ))}
    </span>
  );
}

/** Så länge får en pågående uppdatering av gruppen på sig att hämta besöket. */
const MISSING_VISIT_DELAY_MS = 1500;

/** En länk till ett besök som är raderat eller borttaget från gruppen. */
function MissingVisit({ headingRef }: { headingRef: React.Ref<HTMLHeadingElement> }) {
  const [missing, setMissing] = React.useState(false);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setMissing(true), MISSING_VISIT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pr-13">
      <SheetTitle
        ref={headingRef}
        tabIndex={-1}
        className="flex min-h-11 items-center font-display text-xl leading-tight font-semibold outline-none"
      >
        Besök
      </SheetTitle>
      <SheetDescription role="status" className="text-[15px] leading-normal">
        {missing
          ? "Besöket finns inte här. Det kan ha raderats eller tagits bort från gruppen."
          : "Hämtar besöket…"}
      </SheetDescription>
    </div>
  );
}

export function VisitDetailSheet({
  visitId,
  focusReviewId = null,
  openOwnReview = false,
  open,
  onOpenChange,
  onReviewFlowExit,
}: {
  visitId: string | null;
  focusReviewId?: string | null;
  openOwnReview?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReviewFlowExit?: () => void;
}) {
  const { state, getPlace, memberById, deleteVisit, demoReadOnly } = useStore();
  const { mode, activeGroupId, activeGroupRole, userGroups } = useSession();
  const visit = React.useMemo(
    () => (visitId ? state.visits.find((item) => item.id === visitId) : undefined),
    [visitId, state.visits],
  );
  const place = visit ? getPlace(visit.placeId) : undefined;
  // Besöket försvinner ur gruppen innan frågan om att radera det hunnit stängas.
  const placeNameRef = React.useRef("matstället");
  if (place) placeNameRef.current = place.name;

  const isLive = mode === "live" && !!activeGroupId;
  const isDemo = mode === "demo";
  const groupArchived = state.group.lifecycleStatus === "archived";
  const participantFallback = !!visit && visit.participantIds.includes(state.currentUserId);
  const participationStatus =
    visit?.currentUserParticipationStatus ?? (participantFallback ? "participant" : "none");
  const isParticipant = participationStatus === "participant";
  const isShared = visit?.linkType === "shared";
  // Gruppantal behövs för delning, men inte för att koppla gäster i originalgruppen.
  const activeGroupCount = userGroups.filter((group) => group.lifecycleStatus === "active").length;
  const privateGuests =
    visit?.participants?.filter((participant) => participant.status === "guest") ?? [];
  const hasExternalParticipants = (visit?.externalParticipantCount ?? 0) > 0;
  const linkableGuests = !groupArchived && isLive && !isShared ? privateGuests : [];
  const canUnlink =
    !groupArchived &&
    isLive &&
    isShared &&
    !!visit &&
    (visit.linkedBy === state.currentUserId ||
      activeGroupRole === "owner" ||
      activeGroupRole === "admin");
  const canShare = !groupArchived && isLive && !!visit && isParticipant && activeGroupCount >= 2;
  const canChangeParticipation =
    !!visit &&
    participationStatus !== "none" &&
    visit.createdBy !== state.currentUserId &&
    !groupArchived &&
    !demoReadOnly;
  const currentRole = state.members.find((member) => member.id === state.currentUserId)?.role;
  const canDelete =
    !!visit && canDeleteOriginalVisit(visit, state.currentUserId, currentRole, groupArchived);
  const canEdit =
    !!visit && !demoReadOnly && canEditOriginalVisit(visit, state.currentUserId, groupArchived);

  const visitPeople = React.useMemo(
    () =>
      visit
        ? getVisitPeople(visit, visitDisplayParticipants(visit, memberById), state.currentUserId)
        : null,
    [memberById, state.currentUserId, visit],
  );
  // Med ett eget omdöme ligger valet där, bredvid Ändra.
  const shareInMenu = canShare && !visitPeople?.summary.ownReview;
  const hasSafeMenuItem =
    canEdit || shareInMenu || linkableGuests.length > 0 || canChangeParticipation;
  const hasMenu = hasSafeMenuItem || canUnlink || canDelete;

  const [shareOpen, setShareOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const headingRef = React.useRef<HTMLHeadingElement & HTMLParagraphElement>(null);
  const visitMenuRef = React.useRef<HTMLButtonElement>(null);
  const [guestLinkOpen, setGuestLinkOpen] = React.useState(false);
  const [guestLinkTarget, setGuestLinkTarget] = React.useState<{
    id: string;
    name: string;
  } | null>(null);
  const [confirmUnlink, setConfirmUnlink] = React.useState(false);
  const [confirmDecline, setConfirmDecline] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [unlinking, setUnlinking] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  // Telefonens bakåtknapp stänger det som ligger ovanpå besöket, inte besöket.
  useFlowHistory({
    open: open && (shareOpen || guestLinkOpen || confirmUnlink || confirmDecline || confirmDelete),
    onSystemBack: () => void dismissLayerAbove(null),
  });
  // En fråga om ett besök får aldrig följa med till nästa.
  React.useEffect(() => {
    if (open) return;
    setShareOpen(false);
    setGuestLinkOpen(false);
    setGuestLinkTarget(null);
    setConfirmUnlink(false);
    setConfirmDecline(false);
    setConfirmDelete(false);
  }, [open]);

  async function reload() {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("matrundan:reload"));
    }
  }

  const participation = useOwnVisitParticipation(visit?.id ?? null, reload);

  async function doUnlink() {
    if (!visit || !activeGroupId || groupArchived) return;
    setUnlinking(true);
    try {
      await removeSharedVisitFromGroup(visit.id, activeGroupId);
      toast.success("Besöket är borttaget från gruppen.");
      await closeFlowLayer(() => setConfirmUnlink(false));
      onOpenChange(false);
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte ta bort.");
    } finally {
      setUnlinking(false);
    }
  }

  async function doDelete() {
    if (!visit || groupArchived) return;
    setDeleting(true);
    try {
      await deleteVisit(visit.id);
      toast.success("Besöket är raderat.");
      await closeFlowLayer(() => setConfirmDelete(false));
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte radera besöket.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            headingRef.current?.focus({ preventScroll: true });
          }}
          className="flex w-full flex-col gap-0 p-0 sm:max-w-md [&>button:first-child]:top-[max(0.5rem,env(safe-area-inset-top))] [&>button:first-child]:right-2 [&>button:first-child]:grid [&>button:first-child]:h-11 [&>button:first-child]:w-11 [&>button:first-child]:place-items-center [&>button:first-child]:rounded-full [&>button:first-child]:opacity-100 [&>button:first-child]:hover:bg-secondary [&>button:first-child>svg]:h-5 [&>button:first-child>svg]:w-5"
        >
          {visit && place && visitPeople ? (
            <>
              <header className="flex min-h-14 shrink-0 items-center gap-1 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pr-13 pb-1">
                <p
                  ref={headingRef}
                  tabIndex={-1}
                  className="min-w-0 flex-1 font-display text-xl leading-tight font-semibold outline-none"
                >
                  Besök
                </p>
                {hasMenu ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        ref={visitMenuRef}
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 rounded-full"
                        aria-label="Besöksalternativ"
                      >
                        <MoreHorizontal className="h-5 w-5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="max-w-[calc(100vw-2rem)]">
                      {canEdit ? (
                        <DropdownMenuItem onSelect={() => setEditOpen(true)}>
                          <Pencil className="h-4 w-4" />
                          Redigera besök
                        </DropdownMenuItem>
                      ) : null}
                      {shareInMenu ? (
                        <DropdownMenuItem onSelect={() => setShareOpen(true)}>
                          <UsersRound className="h-4 w-4" />
                          Lägg till i fler grupper
                        </DropdownMenuItem>
                      ) : null}
                      {linkableGuests.map((guest) => (
                        <DropdownMenuItem
                          key={guest.id}
                          onSelect={() => {
                            setGuestLinkTarget({
                              id: guest.id.replace(/^guest:/, ""),
                              name: guest.name,
                            });
                            setGuestLinkOpen(true);
                          }}
                        >
                          <UserRoundCheck className="h-4 w-4" />
                          <span className="min-w-0 truncate">
                            Koppla {guest.name} till gruppmedlem
                          </span>
                        </DropdownMenuItem>
                      ))}
                      {canChangeParticipation ? (
                        participationStatus === "declined" ? (
                          <DropdownMenuItem
                            disabled={participation.saving}
                            onSelect={() => void participation.update(true)}
                          >
                            <Undo2 className="h-4 w-4" />
                            Jag var med
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onSelect={() => setConfirmDecline(true)}>
                            <UserMinus className="h-4 w-4" />
                            Jag var inte med
                          </DropdownMenuItem>
                        )
                      ) : null}
                      {hasSafeMenuItem && (canUnlink || canDelete) ? (
                        <DropdownMenuSeparator />
                      ) : null}
                      {canUnlink ? (
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onSelect={() => setConfirmUnlink(true)}
                        >
                          <Trash2 className="h-4 w-4" />
                          Ta bort från gruppen
                        </DropdownMenuItem>
                      ) : null}
                      {canDelete ? (
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onSelect={() => setConfirmDelete(true)}
                        >
                          <Trash2 className="h-4 w-4" />
                          Radera besöket
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </header>
              <VisitDetailBody
                key={visit.id}
                visit={visit}
                place={place}
                visitPeople={visitPeople}
                focusReviewId={focusReviewId}
                openOwnReview={openOwnReview}
                groupArchived={groupArchived}
                demoReadOnly={demoReadOnly}
                onShare={canShare ? () => setShareOpen(true) : undefined}
                onChanged={reload}
                onReviewFlowExit={onReviewFlowExit}
                guestPrompt={
                  (isLive && activeGroupId) || (isDemo && isShared && !isParticipant) ? (
                    <VisitGuestParticipationPrompt
                      visitId={visit.id}
                      groupId={isLive ? activeGroupId : null}
                      groupArchived={groupArchived}
                      onChanged={reload}
                      demoPending={isDemo && isShared && !isParticipant && hasExternalParticipants}
                    />
                  ) : null
                }
              />
            </>
          ) : open && visitId && !deleting && !unlinking ? (
            <MissingVisit key={visitId} headingRef={headingRef} />
          ) : null}
        </SheetContent>
      </Sheet>

      <DeclineParticipationDialog
        open={confirmDecline}
        onOpenChange={setConfirmDecline}
        saving={participation.saving}
        onConfirm={() =>
          void participation.update(false).then((done) => {
            if (done) setConfirmDecline(false);
          })
        }
      />

      {visit && place ? (
        <EditVisitDialog
          visit={visit}
          place={place}
          open={editOpen}
          onOpenChange={setEditOpen}
          onSaved={reload}
          returnFocusRef={visitMenuRef}
        />
      ) : null}

      {isLive && activeGroupId && !groupArchived ? (
        <>
          <ShareVisitDialog
            visitId={visit?.id ?? null}
            currentGroupId={activeGroupId}
            open={shareOpen}
            onOpenChange={setShareOpen}
            onShared={reload}
          />
          <GuestMemberLinkDialog
            visitId={visit?.id ?? null}
            sourceGroupId={activeGroupId}
            initialGuestId={guestLinkTarget?.id ?? null}
            initialGuestName={guestLinkTarget?.name ?? null}
            open={guestLinkOpen}
            onOpenChange={(nextOpen) => {
              setGuestLinkOpen(nextOpen);
              if (!nextOpen) setGuestLinkTarget(null);
            }}
          />
        </>
      ) : null}

      <AlertDialog open={confirmUnlink} onOpenChange={setConfirmUnlink}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ta bort besöket från gruppen?</AlertDialogTitle>
            <AlertDialogDescription>
              Besöket försvinner från denna grupps historik. Originalbesöket och matstället ligger
              kvar där de skapades.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unlinking}>Avbryt</AlertDialogCancel>
            <AlertDialogAction disabled={unlinking} onClick={doUnlink}>
              {unlinking ? "Tar bort…" : "Ta bort"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Radera besöket på {placeNameRef.current}?</AlertDialogTitle>
            <AlertDialogDescription>
              Besöket, bilderna och alla omdömen tas bort. Nivåer och utmärkelser räknas om. Om
              besöket har lagts till i andra grupper försvinner det även där. Det går inte att
              ångra.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Avbryt</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={doDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 hover:text-destructive-foreground"
            >
              {deleting ? "Raderar…" : "Radera besöket"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
