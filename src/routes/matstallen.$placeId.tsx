import { PlaceMergeAction } from "@/components/matrundan/PlaceMergeAction";
import { resolveGroupPlace } from "@/lib/matrundan/place-merge.repository";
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
import { ArrowLeft, Heart } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { PlaceDataReportDialog } from "@/components/matrundan/PlaceDataReportDialog";
import { PlacePhotos } from "@/components/matrundan/PlacePhotos";
import { PlaceDetailActions } from "@/components/matrundan/PlaceDetailActions";
import {
  PlaceEditButton,
  PlaceOverview,
  type PlacePlanningStatus,
} from "@/components/matrundan/PlaceOverview";
import {
  PlaceAddressLine,
  PlacePracticalInfoAttribution,
  PlacePracticalInfoPanel,
  PlacePracticalInfoProvider,
} from "@/components/matrundan/PlacePracticalInfo";
import { PlaceGroupRating } from "@/components/matrundan/PlaceGroupRating";
import { PlaceVisitHistory } from "@/components/matrundan/PlaceVisitHistory";
import { VisitDetailSheet } from "@/components/matrundan/VisitDetailSheet";
import { VisitDialog } from "@/components/matrundan/VisitDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { appPageTitle } from "@/lib/app-environment";
import { getAttentionPendingVisitReviews } from "@/lib/matrundan/pending-visit-reviews";
import { getPlacePhotos } from "@/lib/matrundan/place-photos";
import { visitDisplayParticipants } from "@/lib/matrundan/visit-display";
import { formatDate, useStore } from "@/lib/matrundan/store";
import { nextStopProposalRevealStorageKey } from "@/lib/matrundan/next-stop-v2";
import { useNextStopV2 } from "@/lib/matrundan/use-next-stop-v2";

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
  const closeVisitSheet = () =>
    navigate({ params: { placeId }, search: { visit: "" }, resetScroll: false });

  const visits = React.useMemo(() => (place ? visitsFor(place.id) : []), [place, visitsFor]);
  const pendingReviewVisits = React.useMemo(
    () => getAttentionPendingVisitReviews(visits, state.currentUserId),
    [state.currentUserId, visits],
  );
  const pendingReviewVisitIds = React.useMemo(
    () => new Set(pendingReviewVisits.map((visit) => visit.id)),
    [pendingReviewVisits],
  );

  const photos = React.useMemo(
    () =>
      getPlacePhotos(
        visits,
        (visit) => visitDisplayParticipants(visit, memberById),
        state.currentUserId,
      ),
    [memberById, state.currentUserId, visits],
  );

  const [unresolved, setUnresolved] = React.useState("");
  const linkKey = JSON.stringify([state.group.id, placeId, state.currentUserId]);
  React.useEffect(() => {
    if (place || mode !== "live" || !z.string().uuid().safeParse(placeId).success) return;
    let active = true;
    void resolveGroupPlace(state.group.id, placeId).then((data) => {
      if (!active) return;
      if (data && data !== placeId) {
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
  const fav = isFavorite(place.id);
  const isNext = nextStop?.selectedPlaceId === place.id;
  const isProposed = nextStop?.proposals.some((proposal) => proposal.placeId === place.id) ?? false;
  const planningStatus: PlacePlanningStatus = isNext ? "next" : isProposed ? "queued" : null;
  const hasNextStop = Boolean(nextStop?.selectedPlaceId || nextStop?.proposals.length);
  const groupArchived = state.group.lifecycleStatus === "archived";
  const placeRemoved = place.collectionStatus === "archived";
  const writable = !groupArchived && !placeRemoved && !demoReadOnly;
  const nextStopWritable = writable && backendReady;
  const canCompleteReview = !groupArchived && !demoReadOnly;
  const latestVisit = visits[0] ?? null;

  const openVisit = (visitId: string) =>
    navigate({ params: { placeId }, search: { visit: visitId }, resetScroll: false });
  const readOnlyNotice = writable
    ? null
    : {
        title: demoReadOnly
          ? "Skrivskyddad exempelgrupp"
          : placeRemoved
            ? "Inte längre i gruppens lista"
            : "Gruppen är arkiverad",
        body: demoReadOnly
          ? "Du kan utforska stället och gruppens påhittade besök, men inte ändra exempeldata."
          : `Tidigare besök, betyg, kommentarer och favoriter finns kvar.${
              placeRemoved && !groupArchived
                ? " En ägare eller administratör kan lägga tillbaka stället för nya besök och planering."
                : " Återaktivera gruppen för att göra ändringar."
            }`,
      };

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
      toast.error(error instanceof Error ? error.message : "Kunde inte uppdatera nästa ställe.");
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
        <div className="flex items-center gap-2">
          {!groupArchived ? <PlaceEditButton place={place} /> : null}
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
      </div>

      <PlacePracticalInfoProvider place={place} groupId={state.group.id} canReport={writable}>
        <Card
          data-next-stop={isNext ? "true" : "false"}
          className="relative overflow-hidden rounded-3xl border-border/70 p-0"
        >
          <PlacePhotos photos={photos} />
          <div className="bg-gradient-to-br from-secondary to-secondary/40 p-4 sm:p-5">
            <PlaceOverview
              place={place}
              planningStatus={planningStatus}
              canChangeSymbol={writable}
              summary={{
                visitCount: visits.length,
                rating,
                latestVisitDate: latestVisit?.date ?? null,
              }}
              belowPhotos={photos.length > 0}
            />
            <PlacePracticalInfoPanel hasVisits={visits.length > 0} />
            {!groupArchived && <PlaceMergeAction placeIds={[place.id]} layout="row" />}

            <PlaceDetailActions
              visitCount={visits.length}
              pendingReviewVisits={canCompleteReview ? pendingReviewVisits : []}
              onOpenPendingReview={openVisit}
              writable={writable}
              readOnlyNotice={readOnlyNotice}
              planned={isNext || isProposed}
              canPropose={nextStopWritable}
              proposing={nextBusy}
              onRegister={() => setVisitOpen(true)}
              onPropose={() =>
                void runNextStop(
                  () => propose(place.id),
                  hasNextStop
                    ? `${place.name} lades till bland förslagen på nästa ställe.`
                    : `${place.name} är gruppens nästa ställe.`,
                  place.id,
                )
              }
            />
          </div>
        </Card>

        <PlaceGroupRating visits={visits} />

        <PlaceVisitHistory
          place={place}
          visits={visits}
          // Med ett väntande omdöme räcker påminnelsen i kortet; med flera visar
          // raderna vilka besök det gäller.
          pendingReviewVisitIds={
            canCompleteReview && pendingReviewVisitIds.size > 1
              ? pendingReviewVisitIds
              : new Set<string>()
          }
        />

        <footer className="space-y-1 border-t border-border/50 pt-3 text-xs text-muted-foreground">
          <PlaceAddressLine />
          <p className="px-1">
            Tillagt av {memberById(place.addedBy)?.name ?? "någon"} · {formatDate(place.addedAt)}
          </p>
          {!demoReadOnly && !groupArchived ? (
            <PlaceDataReportDialog place={place} canClose={writable} />
          ) : null}
          <PlacePracticalInfoAttribution />
        </footer>
      </PlacePracticalInfoProvider>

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
