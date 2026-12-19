import { PlaceMergeAction } from "@/components/matrundan/PlaceMergeAction";
import { supabase } from "@/integrations/supabase/client";
import * as React from "react";
import {
  createFileRoute,
  Link,
  stripSearchParams,
  useNavigate,
  useParams,
  useRouter,
} from "@tanstack/react-router";
import { fallback, zodValidator } from "@tanstack/zod-adapter";
import {
  ArrowLeft,
  Flag,
  Heart,
  ListX,
  Loader2,
  MessageCircle,
  Plus,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { PlaceAdminDialog } from "@/components/matrundan/PlaceAdminDialog";
import { PlaceDataReportDialog } from "@/components/matrundan/PlaceDataReportDialog";
import {
  PlacePracticalInfoPanel,
  PlacePracticalInfoProvider,
} from "@/components/matrundan/PlacePracticalInfo";
import { OccasionGuide } from "@/components/matrundan/OccasionPicker";
import { PlaceThumb } from "@/components/matrundan/PlaceCard";
import { PlaceSymbolDialog } from "@/components/matrundan/PlaceSymbolDialog";
import { RatingStars } from "@/components/matrundan/Rating";
import { VisitDetailSheet } from "@/components/matrundan/VisitDetailSheet";
import { VisitDialog } from "@/components/matrundan/VisitDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { appPageTitle } from "@/lib/app-environment";
import { normalizeOccasionClassification } from "@/lib/matrundan/occasions";
import {
  effectiveReviewModel,
  effectiveReviewOverall,
  reviewModelIncludesAtmosphere,
} from "@/lib/matrundan/review-model";
import { getAttentionPendingVisitReviews } from "@/lib/matrundan/pending-visit-reviews";
import { formatDate, useStore } from "@/lib/matrundan/store";
import { nextStopProposalRevealStorageKey } from "@/lib/matrundan/next-stop-v2";
import { useNextStopV2 } from "@/lib/matrundan/use-next-stop-v2";
import { CATEGORY_LABEL, OCCASION_DESCRIPTION, OCCASION_LABEL } from "@/lib/matrundan/types";
import { formatVisitContext } from "@/lib/matrundan/visit-context";
import { getVisitPhotos } from "@/lib/matrundan/visit-photo";
import { formatRating } from "@/lib/matrundan/version";

const PLACE_SEARCH_DEFAULTS = { visit: "" };

const placeSearchSchema = z.object({
  visit: fallback(z.string(), "").default(""),
});

export const Route = createFileRoute("/matstallen/$placeId")({
  validateSearch: zodValidator(placeSearchSchema),
  search: {
    middlewares: [stripSearchParams(PLACE_SEARCH_DEFAULTS)],
  },
  head: () => ({
    meta: [
      { title: appPageTitle("Matställe") },
      {
        name: "description",
        content: "Detaljer, besök och betyg för ett matställe.",
      },
      { property: "og:title", content: appPageTitle("Matställe") },
      { property: "og:description", content: "Detaljer, besök och betyg." },
    ],
  }),
  component: PlaceDetail,
  notFoundComponent: NotFound,
});

function NotFound() {
  return (
    <div className="p-8 text-center">
      <p className="text-sm text-muted-foreground">Stället hittades inte.</p>
      <Link to="/matstallen" className="mt-4 inline-block text-primary underline">
        Till matställen
      </Link>
    </div>
  );
}

function PlaceDetail() {
  const { placeId } = useParams({ from: "/matstallen/$placeId" });
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/matstallen/$placeId" });
  const router = useRouter();
  const {
    getPlace,
    mode,
    visitsFor,
    avgRating,
    isFavorite,
    toggleFavorite,
    state,
    demoReadOnly,
    memberById,
  } = useStore();
  const { nextStop, backendReady, propose } = useNextStopV2();
  const place = getPlace(placeId);
  const [visitOpen, setVisitOpen] = React.useState(false);
  const [nextBusy, setNextBusy] = React.useState(false);
  const openVisitId = search.visit || null;
  const closeVisitSheet = () => navigate({ params: { placeId }, search: { visit: "" } });

  const visits = React.useMemo(() => (place ? visitsFor(place.id) : []), [place, visitsFor]);
  const pendingReviewVisits = React.useMemo(
    () => getAttentionPendingVisitReviews(visits, state.currentUserId),
    [state.currentUserId, visits],
  );
  const pendingReviewVisitIds = React.useMemo(
    () => new Set(pendingReviewVisits.map((visit) => visit.id)),
    [pendingReviewVisits],
  );
  const nextPendingReviewVisit = pendingReviewVisits[0] ?? null;
  const detail = React.useMemo(() => {
    const ratedReviews = visits.flatMap((visit) =>
      (visit.visibleReviews ?? []).flatMap((review) => {
        const overall = effectiveReviewOverall(review, visit.isTakeaway === true);
        return visit.participantIds.includes(review.userId) &&
          review.ratingVisible &&
          overall != null
          ? [{ review, visit }]
          : [];
      }),
    );
    const avg = (values: number[]) =>
      values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : 0;
    const dimension = (key: "taste" | "value" | "service" | "atmosphere") =>
      avg(
        ratedReviews.flatMap(({ review, visit }) => {
          if (
            key === "atmosphere" &&
            !reviewModelIncludesAtmosphere(
              effectiveReviewModel(review.reviewModel, visit.isTakeaway === true),
            )
          ) {
            return [];
          }
          const value = review[key];
          return value != null ? [value] : [];
        }),
      );
    return {
      taste: dimension("taste"),
      value: dimension("value"),
      service: dimension("service"),
      atmosphere: dimension("atmosphere"),
    };
  }, [visits]);

  const [unresolved, setUnresolved] = React.useState("");
  const linkKey = JSON.stringify([state.group.id, placeId, state.currentUserId]);
  React.useEffect(() => {
    if (place || mode !== "live" || !z.string().uuid().safeParse(placeId).success) return;
    let active = true;
    void supabase
      .rpc("resolve_group_place_v1", { _group: state.group.id, _place: placeId })
      .then(({ data, error }) => {
        if (!active) return;
        if (!error && data && data !== placeId) {
          void navigate({ params: { placeId: data }, search, replace: true });
        } else setUnresolved(linkKey);
      });
    return () => {
      active = false;
    };
  }, [linkKey, mode, navigate, place, placeId, search, state.group.id]);
  if (
    !place &&
    mode === "live" &&
    unresolved !== linkKey &&
    z.string().uuid().safeParse(placeId).success
  )
    return (
      <p className="p-5 text-sm" role="status">
        Hämtar stället…
      </p>
    );
  if (!place) return <NotFound />;

  const rating = avgRating(place.id);
  const occasions = normalizeOccasionClassification(place.occasions);
  const fav = isFavorite(place.id);
  const isNext = nextStop?.selectedPlaceId === place.id;
  const isProposed = nextStop?.proposals.some((proposal) => proposal.placeId === place.id) ?? false;
  const hasNextStop = Boolean(nextStop?.selectedPlaceId || nextStop?.proposals.length);
  const groupArchived = state.group.lifecycleStatus === "archived";
  const placeRemoved = place.collectionStatus === "archived";
  const writable = !groupArchived && !placeRemoved && !demoReadOnly;
  const nextStopWritable = writable && backendReady;
  const canCompleteReview = !groupArchived && !demoReadOnly;
  const latestVisit = visits[0] ?? null;
  const latestParticipantNames = latestVisit
    ? Array.from(
        new Set(
          latestVisit.participants?.length
            ? latestVisit.participants
                .filter((participant) => participant.status !== "guest")
                .map((participant) => participant.name)
            : latestVisit.participantIds
                .map((participantId) => memberById(participantId)?.name)
                .filter((name): name is string => Boolean(name)),
        ),
      )
    : [];
  const latestParticipantSummary = latestParticipantNames.length
    ? `${latestParticipantNames.slice(0, 2).join(", ")}${
        latestParticipantNames.length > 2 ? ` +${latestParticipantNames.length - 2}` : ""
      }`
    : null;

  const goBack = () => {
    if (window.history.length > 1) router.history.back();
    else router.navigate({ to: "/matstallen" });
  };

  async function runNextStop(
    operation: () => Promise<void>,
    success: string,
    revealPlaceId?: string,
  ) {
    if (nextBusy) return;
    setNextBusy(true);
    const storageKey = nextStopProposalRevealStorageKey();
    if (revealPlaceId && typeof window !== "undefined") {
      window.sessionStorage.setItem(storageKey, revealPlaceId);
    }
    try {
      await operation();
      toast.success(success);
    } catch (error) {
      if (revealPlaceId && typeof window !== "undefined") {
        window.sessionStorage.removeItem(storageKey);
      }
      toast.error(error instanceof Error ? error.message : "Kunde inte uppdatera nästa stopp.");
    } finally {
      setNextBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 pt-2 md:max-w-3xl">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Button
          variant="ghost"
          onClick={goBack}
          className="-ml-2 h-11 min-w-11 gap-1 rounded-full px-3 text-sm text-muted-foreground hover:text-foreground"
          aria-label="Gå tillbaka till matställen"
        >
          <ArrowLeft className="h-4 w-4" /> Tillbaka
        </Button>
        {writable ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void toggleFavorite(place.id)}
            aria-pressed={fav}
            aria-label={fav ? "Ta bort favorit" : "Markera som favorit"}
            className="h-11 w-11 shrink-0 rounded-full border border-border/70 bg-background/70 shadow-sm backdrop-blur hover:bg-background"
          >
            <Heart
              className={fav ? "h-5 w-5 fill-primary stroke-primary" : "h-5 w-5 text-foreground"}
            />
          </Button>
        ) : null}
      </div>

      <PlacePracticalInfoProvider place={place} groupId={state.group.id} canReport={writable}>
        <Card
          data-next-stop={isNext ? "true" : "false"}
          className="relative overflow-hidden rounded-3xl border-border/70 p-0"
        >
          <div className="bg-gradient-to-br from-secondary to-secondary/40 p-4 sm:p-5">
            <div
              data-testid="place-identity-grid"
              className="grid min-h-16 grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 min-[390px]:min-h-20 min-[390px]:grid-cols-[5rem_minmax(0,1fr)] sm:gap-x-4"
            >
              {writable ? (
                <PlaceSymbolDialog
                  place={place}
                  trigger={
                    <button
                      type="button"
                      className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      aria-label={`Ändra symbol för ${place.name}`}
                    >
                      <PlaceThumb place={place} size="detail" />
                    </button>
                  }
                />
              ) : (
                <PlaceThumb place={place} size="detail" />
              )}
              <div className="min-w-0 self-center">
                <div className="text-[11px] font-medium tracking-wide text-muted-foreground">
                  {CATEGORY_LABEL[place.category]}
                </div>
                <h1 className="font-display text-2xl font-semibold leading-tight md:text-3xl">
                  {place.name}
                </h1>
              </div>
            </div>

            {placeRemoved ? (
              <div className="mt-3">
                <Badge variant="outline" className="whitespace-normal rounded-2xl text-left">
                  <ListX className="mr-1 h-3 w-3 shrink-0" /> Inte längre i gruppens lista
                </Badge>
              </div>
            ) : null}

            <PlacePracticalInfoPanel />
            {!groupArchived && <PlaceMergeAction placeIds={[place.id]} />}
          </div>

          {latestVisit ? (
            <div className="border-t border-border/60 bg-background/60 px-4 py-3 sm:px-5">
              <div className="flex items-start gap-2.5">
                <UsersRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    {rating.count > 0 ? (
                      <>
                        <RatingStars value={rating.overall} size={13} />
                        <span className="font-medium">{formatRating(rating.overall)}</span>
                        <span aria-hidden="true" className="text-muted-foreground">
                          ·
                        </span>
                      </>
                    ) : null}
                    <span className="font-medium">{visits.length} besök</span>
                  </div>
                  <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Senast {formatDate(latestVisit.date)}
                    {latestParticipantSummary ? ` · ${latestParticipantSummary}` : ""}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <div
            className={latestVisit ? "space-y-2 p-4" : "space-y-2 border-t border-border/60 p-4"}
          >
            {canCompleteReview && nextPendingReviewVisit ? (
              <div
                aria-label="Omdöme att komplettera på matstället"
                className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-3"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      {pendingReviewVisits.length === 1
                        ? "Lämna ditt omdöme"
                        : `${pendingReviewVisits.length} besök här att tycka till om`}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {pendingReviewVisits.length === 1
                        ? `Från besöket ${formatDate(nextPendingReviewVisit.date)}.`
                        : `Öppna det senaste, från ${formatDate(nextPendingReviewVisit.date)}.`}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2 min-h-11"
                  onClick={() =>
                    navigate({
                      params: { placeId },
                      search: { visit: nextPendingReviewVisit.id },
                    })
                  }
                >
                  <MessageCircle className="h-4 w-4" />
                  Lämna omdöme
                </Button>
              </div>
            ) : null}

            {writable ? (
              <>
                <Button
                  size="lg"
                  onClick={() => setVisitOpen(true)}
                  className="h-12 w-full text-base"
                >
                  <Plus className="h-4 w-4" />
                  {visits.length > 0 ? "Registrera besök igen" : "Registrera besök"}
                </Button>
                {isNext ? (
                  <Button
                    variant="secondary"
                    aria-pressed="true"
                    disabled
                    className="min-h-11 w-full whitespace-normal"
                  >
                    <Flag className="h-4 w-4 shrink-0" />
                    Nästa stopp
                  </Button>
                ) : isProposed ? (
                  <Button
                    variant="secondary"
                    aria-pressed="false"
                    disabled
                    className="min-h-11 w-full whitespace-normal"
                  >
                    <Flag className="h-4 w-4 shrink-0" />
                    På förslag
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    aria-pressed="false"
                    disabled={!nextStopWritable || nextBusy}
                    onClick={() =>
                      void runNextStop(
                        () => propose(place.id),
                        hasNextStop
                          ? `${place.name} lades till bland förslagen på nästa stopp.`
                          : `${place.name} är gruppens nästa stopp.`,
                        place.id,
                      )
                    }
                    className="min-h-11 w-full whitespace-normal"
                  >
                    {nextBusy ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                    ) : (
                      <Flag className="h-4 w-4 shrink-0" />
                    )}
                    Föreslå som nästa stopp
                  </Button>
                )}
              </>
            ) : (
              <div className="rounded-2xl border border-border/70 bg-muted/40 p-3 text-sm">
                <div className="font-medium">
                  {demoReadOnly
                    ? "Skrivskyddad exempelgrupp"
                    : placeRemoved
                      ? "Inte längre i gruppens lista"
                      : "Gruppen är arkiverad"}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {demoReadOnly
                    ? "Du kan utforska stället och gruppens påhittade besök, men inte ändra exempeldata."
                    : `Tidigare besök, betyg, kommentarer och favoriter finns kvar.${
                        placeRemoved && !groupArchived
                          ? " En ägare eller administratör kan lägga tillbaka stället för nya besök och planering."
                          : " Återaktivera gruppen för att göra ändringar."
                      }`}
                </p>
              </div>
            )}
          </div>
        </Card>
      </PlacePracticalInfoProvider>

      <section>
        <h2 className="mb-2 font-display text-lg">
          {visits.length > 0 ? `Besök (${visits.length})` : "Besök"}
        </h2>
        {visits.length === 0 ? (
          <Card className="rounded-2xl border-dashed bg-transparent px-4 py-3 text-center shadow-none">
            <p className="text-xs leading-5 text-muted-foreground">
              {writable ? "Ingen har varit här än." : "Inga registrerade besök finns i historiken."}
            </p>
          </Card>
        ) : (
          <div className="space-y-2">
            {visits.map((visit) => {
              const author = memberById(visit.createdBy);
              const pendingReview = canCompleteReview && pendingReviewVisitIds.has(visit.id);
              const photoCount = getVisitPhotos(visit).length;
              const visibleParticipants =
                visit.participants && visit.participants.length > 0
                  ? visit.participants
                  : visit.participantIds.map((participantId) => {
                      const member = memberById(participantId);
                      return {
                        id: participantId,
                        name: member?.name ?? "Okänd",
                        avatar: member?.avatar ?? null,
                        avatarImage: member?.avatarImage ?? null,
                        status: "active" as const,
                      };
                    });
              return (
                <button
                  key={visit.id}
                  type="button"
                  onClick={() =>
                    navigate({
                      params: { placeId },
                      search: { visit: visit.id },
                    })
                  }
                  className="w-full rounded-2xl border border-border/70 bg-card p-3 text-left transition-colors hover:bg-accent focus:bg-accent focus:outline-none focus:ring-2 focus:ring-ring"
                  aria-label={`Öppna besök av ${author?.name ?? "medlem"} ${formatDate(
                    visit.date,
                  )}`}
                >
                  <div className="flex items-start gap-3">
                    {visit.photo?.url ? (
                      <div className="relative h-16 w-20 shrink-0">
                        <img
                          src={visit.photo.url}
                          alt=""
                          className="h-full w-full rounded-xl border border-border/70 object-cover"
                        />
                        {photoCount > 1 ? (
                          <span className="absolute bottom-1 right-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[10px] font-medium shadow-sm">
                            +{photoCount - 1}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-lg">
                        {author?.avatar ?? "🙂"}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm">
                          <span className="font-medium">{author?.name}</span>
                          <span className="text-muted-foreground">
                            {" "}
                            · {formatVisitContext(visit)} · {formatDate(visit.date)}
                          </span>
                        </div>
                        <RatingStars value={visit.overall} size={12} />
                      </div>
                      {pendingReview ? (
                        <div className="mt-1 flex items-center gap-1 text-xs font-medium text-primary">
                          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>Lämna ditt omdöme</span>
                        </div>
                      ) : null}
                      <div className="mt-1 flex flex-wrap gap-1">
                        {visibleParticipants.map((participant) => (
                          <span
                            key={participant.id}
                            className="rounded-full bg-secondary px-2 py-0.5 text-[11px]"
                          >
                            {participant.avatar ?? "🙂"} {participant.name}
                            {participant.status === "guest" ? " · Gäst" : ""}
                          </span>
                        ))}
                        {(visit.externalParticipantCount ?? 0) > 0 ? (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                            +{visit.externalParticipantCount} utanför gruppen
                          </span>
                        ) : null}
                      </div>
                      {visit.comment ? (
                        <div className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground">
                          <MessageCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{visit.comment}</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2 grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <h2 className="min-w-0 font-display text-lg">Om stället</h2>
          {!demoReadOnly ? <PlaceAdminDialog place={place} /> : null}
        </div>
        <Card className="space-y-3 rounded-2xl border-border/70 p-4">
          {place.cuisines.length > 0 ? (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">Kök och inriktning</div>
              <div className="flex flex-wrap gap-1.5">
                {place.cuisines.map((cuisine) => (
                  <Badge key={cuisine} variant="secondary" className="rounded-full">
                    {cuisine}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}
          {occasions.length > 0 ? (
            <div className="space-y-1.5">
              <div className="flex min-h-11 items-center gap-1">
                <span className="text-xs font-medium text-muted-foreground">Typ av upplevelse</span>
                <OccasionGuide compact />
              </div>
              <div className="flex flex-wrap gap-2">
                {occasions.map((occasion) => (
                  <Badge
                    key={occasion}
                    variant="outline"
                    title={OCCASION_DESCRIPTION[occasion]}
                    className="rounded-full border-mustard/60 bg-mustard/25 text-mustard-foreground"
                  >
                    {OCCASION_LABEL[occasion]}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}
          {place.notes ? <p className="text-sm text-muted-foreground">{place.notes}</p> : null}
          <div className="text-xs text-muted-foreground">
            Tillagt av {memberById(place.addedBy)?.name ?? "någon"} · {formatDate(place.addedAt)}
          </div>
        </Card>
      </section>

      {rating.count > 0 ? (
        <section>
          <h2 className="mb-2 font-display text-lg">Betygsdetaljer</h2>
          <p className="mb-2 text-xs text-muted-foreground">
            Snitt per aspekt från de omdömen där aspekten ingår.
          </p>
          <Card
            className={`grid gap-3 rounded-2xl border-border/70 p-4 ${
              detail.atmosphere > 0 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"
            }`}
          >
            <RatingCell label="Smak" value={detail.taste} />
            <RatingCell label="Prisvärd" value={detail.value} />
            <RatingCell label="Service" value={detail.service} />
            {detail.atmosphere > 0 ? (
              <RatingCell label="Atmosfär" value={detail.atmosphere} />
            ) : null}
          </Card>
        </section>
      ) : null}

      {!demoReadOnly && !groupArchived ? (
        <div className="pt-1">
          <PlaceDataReportDialog place={place} triggerLabel="Rapportera felaktig information" />
        </div>
      ) : null}

      {writable ? (
        <VisitDialog open={visitOpen} onOpenChange={setVisitOpen} placeId={place.id} />
      ) : null}
      <VisitDetailSheet
        visitId={openVisitId}
        open={!!openVisitId}
        onOpenChange={(open) => !open && closeVisitSheet()}
      />
    </div>
  );
}

function RatingCell({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-center">
      <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-xl font-semibold">
        {value > 0 ? formatRating(value) : "–"}
      </div>
      <RatingStars value={value} size={11} className="mt-1 justify-center" />
    </div>
  );
}
