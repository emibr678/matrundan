import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { HomeAttentionCard } from "@/components/matrundan/HomeAttentionCard";
import { formatRecentDate } from "@/lib/matrundan/recent-visits";
import { formatDate } from "@/lib/matrundan/store";

export interface PendingVisitReviewItem {
  visitId: string;
  placeName: string;
  visitDate: string;
}

export function PendingVisitReviewCard({
  visits,
  compact = false,
}: {
  visits: PendingVisitReviewItem[];
  compact?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const firstVisit = visits[0];

  if (!firstVisit) return null;

  const title =
    visits.length === 1
      ? "Du har ett besök att tycka till om"
      : `Du har ${visits.length} besök att tycka till om`;
  const displayDate = compact ? formatRecentDate : formatDate;
  const summary =
    visits.length === 1
      ? `${firstVisit.placeName} · ${displayDate(firstVisit.visitDate)}`
      : `Senast: ${firstVisit.placeName} · ${displayDate(firstVisit.visitDate)}`;

  function renderCompact() {
    const content = (
      <>
        <MessageCircle className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{title}</span>
          <span className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {summary}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
      </>
    );
    const style =
      "flex w-full items-center gap-2 rounded-xl bg-card/70 px-3 py-2.5 text-left hover:bg-card focus-visible:ring-2 focus-visible:ring-ring";
    return visits.length === 1 ? (
      <Link
        className={style}
        to="/besok"
        search={{ visit: firstVisit.visitId, from: "home" }}
        aria-label={`Öppna ${firstVisit.placeName} och lämna omdöme`}
      >
        {content}
      </Link>
    ) : (
      <button
        className={style}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Välj besök att lämna omdöme på"
      >
        {content}
      </button>
    );
  }
  const actions =
    visits.length === 1 ? (
      <Button asChild size="sm">
        <Link
          to="/besok"
          search={{ visit: firstVisit.visitId, from: "home" }}
          aria-label={`Öppna ${firstVisit.placeName} och lämna omdöme`}
        >
          Lämna omdöme
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </Button>
    ) : (
      <Button
        type="button"
        size="sm"
        aria-label="Välj besök att lämna omdöme på"
        onClick={() => setOpen(true)}
      >
        Välj besök
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    );

  return (
    <>
      {compact ? (
        renderCompact()
      ) : (
        <HomeAttentionCard
          icon={MessageCircle}
          title={title}
          description={<span className="block truncate">{summary}</span>}
          actions={actions}
        />
      )}

      {visits.length > 1 ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[85dvh] w-[calc(100vw-2rem)] max-w-md overflow-hidden p-0">
            <DialogHeader className="px-5 pb-2 pt-5 text-left">
              <DialogTitle>Besök att tycka till om</DialogTitle>
              <DialogDescription>Välj vilket besök du vill börja med.</DialogDescription>
            </DialogHeader>
            <div className="min-h-0 space-y-2 overflow-y-auto px-5 pb-5">
              {visits.map((visit) => (
                <Link
                  key={visit.visitId}
                  to="/besok"
                  search={{ visit: visit.visitId, from: "home" }}
                  onClick={() => setOpen(false)}
                  className="flex min-h-14 min-w-0 items-center gap-3 rounded-xl border border-border/70 px-3 py-3 text-left transition hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{visit.placeName}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">
                      {displayDate(visit.visitDate)}
                    </span>
                  </span>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
