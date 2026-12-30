import { Flag, Plus } from "lucide-react";

export function NextStopHeading({
  queuedCount = 0,
  note,
  onSuggest,
  busy = null,
}: {
  queuedCount?: number;
  /** Kort upplysning bredvid rubriken, till exempel vem som ser förslaget. */
  note?: string | null;
  /** Öppnar arket där man slumpar eller själv väljer ett ställe till. */
  onSuggest?: () => void;
  busy?: string | null;
}) {
  const badge = note ?? (queuedCount > 0 ? `${queuedCount} på tur` : null);
  return (
    <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground">
          <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Nästa stopp
        </div>
        {badge ? (
          <span className="rounded-full bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground">
            {badge}
          </span>
        ) : null}
      </div>
      {onSuggest ? (
        <button
          type="button"
          onClick={onSuggest}
          disabled={busy !== null}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-mustard/50 px-3 py-1.5 text-xs font-medium text-mustard-foreground disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Föreslå ett till
        </button>
      ) : null}
    </div>
  );
}
