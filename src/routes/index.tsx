import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Compass, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RecentVisits } from "@/components/matrundan/RecentVisits";
import { appPageTitle } from "@/lib/app-environment";
import { useStore } from "@/lib/matrundan/store";
import { VisitDialog } from "@/components/matrundan/VisitDialog";
import { NextStopCard } from "@/components/matrundan/NextStopCard";
import { AppNudges } from "@/components/matrundan/AppNudges";
import { HomeAttentionCard } from "@/components/matrundan/HomeAttentionCard";
import { PendingVisitReviewCard } from "@/components/matrundan/PendingVisitReviewCard";
import { useProductTourActive } from "@/components/matrundan/ProductIntroDialog";
import { resolveHomeAttention } from "@/lib/matrundan/home-attention";
import { shouldShowPersonalJourneyIntro, USER_GUIDANCE } from "@/lib/matrundan/user-guidance";
import { useUserGuidance } from "@/lib/matrundan/user-guidance-context";
import { getAttentionPendingVisitReviews } from "@/lib/matrundan/pending-visit-reviews";
import { useSession } from "@/lib/matrundan/session";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: appPageTitle("Hem") },
      {
        name: "description",
        content: "Se gruppens nästa ställe och senaste besök.",
      },
      { property: "og:title", content: appPageTitle("Hem") },
      {
        property: "og:description",
        content: "Nästa ställe och gruppens gemensamma matresa.",
      },
    ],
  }),
  component: Home,
});

export function Home() {
  const { state, demoReadOnly, getPlace } = useStore();
  const { mode, userGroups, pendingGroupInvitations, pendingGroupInvitationsReady } = useSession();
  const productTourActive = useProductTourActive();
  const { status: guidanceStatus, isAcknowledged, acknowledge } = useUserGuidance();
  const coreIntroAcknowledged = isAcknowledged(USER_GUIDANCE.coreIntro);
  const personalJourneyIntroAcknowledged = isAcknowledged(USER_GUIDANCE.personalJourneyIntro);
  const activeGroupCount = userGroups.filter((group) => group.lifecycleStatus === "active").length;
  const personalJourneyIntroEligible = shouldShowPersonalJourneyIntro({
    isLive: mode === "live",
    activeGroupCount,
    guidanceReady: guidanceStatus === "ready",
    coreIntroAcknowledged,
    acknowledged: personalJourneyIntroAcknowledged,
    productTourActive,
  });
  const [visitTarget, setVisitTarget] = React.useState<{
    placeId: string;
    completeNextStopOnSave: boolean;
  } | null>(null);
  const groupArchived = state.group.lifecycleStatus === "archived";
  const canWrite = !groupArchived && !demoReadOnly;
  const activePlaces = React.useMemo(
    () => state.places.filter((place) => place.collectionStatus !== "archived"),
    [state.places],
  );
  const pendingReviewVisits = React.useMemo(
    () =>
      groupArchived
        ? []
        : getAttentionPendingVisitReviews(state.visits, state.currentUserId, new Date()),
    [groupArchived, state.currentUserId, state.visits],
  );
  const pendingReviewItems = pendingReviewVisits.map((visit) => ({
    visitId: visit.id,
    placeName: getPlace(visit.placeId)?.name ?? "Matställe",
    visitDate: visit.date,
  }));
  const attentionKind = resolveHomeAttention(
    pendingGroupInvitationsReady,
    pendingGroupInvitations.length,
    pendingReviewItems.length,
    personalJourneyIntroEligible,
  );

  const pendingInvitationTitle =
    pendingGroupInvitations.length === 1
      ? "Du har en gruppinbjudan"
      : `Du har ${pendingGroupInvitations.length} gruppinbjudningar`;
  const pendingInvitationDescription =
    pendingGroupInvitations.length === 1
      ? `${pendingGroupInvitations[0]?.invited_by_name || "En medlem"} har bjudit in dig till ${pendingGroupInvitations[0]?.group_name}.`
      : "Öppna för att välja vilka grupper du vill gå med i.";

  return (
    <div className="mx-auto max-w-2xl space-y-4 pt-2 md:space-y-6 md:max-w-3xl">
      {attentionKind === "group-invitation" ? (
        <section aria-label="Gruppinbjudningar">
          <HomeAttentionCard
            icon={UserPlus}
            title={pendingInvitationTitle}
            description={pendingInvitationDescription}
            actions={
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  window.dispatchEvent(new Event("matrundan:open-group-invitations"));
                }}
              >
                {pendingGroupInvitations.length === 1 ? "Visa inbjudan" : "Visa inbjudningar"}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            }
          />
        </section>
      ) : attentionKind === "pending-review" ? (
        <section aria-label="Omdömen att komplettera">
          <PendingVisitReviewCard compact visits={pendingReviewItems} />
        </section>
      ) : attentionKind === "personal-journey-intro" ? (
        <section aria-label="Introduktion till Min matresa">
          <HomeAttentionCard
            icon={Compass}
            title="Upptäck Min matresa"
            description={
              <>
                Nu när du är med i flera grupper får du i{" "}
                <strong className="font-medium text-foreground">Min matresa</strong> en samlad
                överblick över dina besök, din topplista och statistik från alla dina grupper.
              </>
            }
            actions={
              <>
                <Button asChild type="button" size="sm">
                  <Link
                    to="/min-matresa"
                    onClick={() => void acknowledge(USER_GUIDANCE.personalJourneyIntro)}
                  >
                    Öppna Min matresa
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void acknowledge(USER_GUIDANCE.personalJourneyIntro)}
                >
                  Stäng
                </Button>
              </>
            }
          />
        </section>
      ) : attentionKind === "app-nudge" && !productTourActive ? (
        <AppNudges />
      ) : null}

      <NextStopCard
        activePlaces={activePlaces}
        canWrite={canWrite}
        onRegisterVisit={(placeId) => setVisitTarget({ placeId, completeNextStopOnSave: true })}
      />

      <RecentVisits key={state.group.id} />

      {canWrite ? (
        <VisitDialog
          open={visitTarget !== null}
          onOpenChange={(open) => !open && setVisitTarget(null)}
          placeId={visitTarget?.placeId ?? null}
          completeNextStopOnSave={visitTarget?.completeNextStopOnSave ?? false}
        />
      ) : null}
    </div>
  );
}
