import { Flag, Loader2, Shuffle } from "lucide-react";

export function NextStopHeading({
  showShuffle = false,
  queuedCount = 0,
  note,
  onShuffle,
  busy = null,
}: {
  showShuffle?: boolean;
  queuedCount?: number;
  /** Kort upplysning bredvid rubriken, till exempel vem som ser förslaget. */
  note?: string | null;
  onShuffle?: () => void;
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
      {showShuffle && onShuffle ? (
        <button
          type="button"
          onClick={onShuffle}
          disabled={busy !== null}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-mustard/50 px-3 py-1.5 text-xs font-medium text-mustard-foreground disabled:opacity-50"
        >
          {busy === "shuffle" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Shuffle className="h-3.5 w-3.5" />
          )}
          Slumpa förslag
        </button>
      ) : null}
    </div>
  );
}
