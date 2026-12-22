import { Users2 } from "lucide-react";
import type { Visit, VisitParticipant } from "@/lib/matrundan/types";
import { getVisitPhotos } from "@/lib/matrundan/visit-photo";
import { cn } from "@/lib/utils";

/** Besökets första bild med antal fler bilder, för besöksrader i listor. */
export function VisitPhotoThumb({ visit, className }: { visit: Visit; className?: string }) {
  if (!visit.photo?.url) return null;
  const photoCount = getVisitPhotos(visit).length;
  return (
    <div className={cn("relative shrink-0", className)}>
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
  );
}

/** Faktiska deltagare och gäster som chips, plus antal deltagare utanför gruppen. */
export function VisitParticipantChips({
  participants,
  externalParticipantCount = 0,
  className,
}: {
  participants: VisitParticipant[];
  externalParticipantCount?: number;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {participants.map((participant) => (
        <span
          key={participant.id}
          className="max-w-full truncate rounded-full bg-secondary px-2 py-0.5 text-[11px]"
        >
          {participant.avatar ?? "🙂"} {participant.name}
          {participant.status === "guest" ? " · Gäst" : ""}
        </span>
      ))}
      {externalParticipantCount > 0 ? (
        <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
          <Users2 className="mr-1 h-3 w-3" />+{externalParticipantCount} utanför gruppen
        </span>
      ) : null}
    </div>
  );
}
