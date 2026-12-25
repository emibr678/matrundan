import * as React from "react";
import { ChevronLeft, ChevronRight, Loader2, MoreHorizontal, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";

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
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { dismissLayerAbove, useFlowHistory } from "@/components/ui/flow-layer-history";
import { useStore } from "@/lib/matrundan/store";
import type { Visit, VisitPhoto } from "@/lib/matrundan/types";
import {
  possessiveName,
  shortenComment,
  visitPhotoLabel,
  type VisitPerson,
} from "@/lib/matrundan/visit-people";
import { canDeleteVisitPhoto, photoKey } from "@/lib/matrundan/visit-photo";
import { cn } from "@/lib/utils";

import { MemberAvatar } from "./MemberAvatar";
import { MissingVisitPhoto } from "./MissingVisitPhoto";
import { ShareOwnVisitPhotoDialog } from "./ShareOwnVisitPhotoDialog";
import { useVisitContentImpact } from "./useVisitContentImpact";

export interface VisitPhotoEntry {
  visit: Visit;
  photo: VisitPhoto;
  /** De som var med på besöket, för bildens upphov. */
  people: VisitPerson[];
  /** När bilden togs. Visas när bilderna kommer från flera besök. */
  caption?: string;
}

/**
 * Det personen som tog bilden skrev om besöket. Ligger under bilden, aldrig
 * ovanpå, och följer med när man sveper.
 */
function PhotoComment({ comment }: { comment: string }) {
  const [expanded, setExpanded] = React.useState(false);
  const short = shortenComment(comment);
  return (
    <figcaption className="max-h-[50%] w-full max-w-prose shrink-0 overflow-y-auto px-6 pt-4 text-center">
      <p className="font-display text-lg leading-snug font-medium text-balance whitespace-pre-line italic [overflow-wrap:anywhere]">
        {expanded ? comment : short}
      </p>
      {short !== comment ? (
        <button
          type="button"
          className="min-h-11 px-3 text-sm font-medium text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? "Visa mindre" : "Visa mer"}
        </button>
      ) : null}
    </figcaption>
  );
}

/**
 * Bilder från ett eller flera besök i stort format. Här delas och tas enskilda
 * bilder bort; egna bilder läggs till och byts tillsammans med det egna omdömet.
 */
export function VisitPhotoViewer({
  entries,
  source = "besöket",
  openIndex,
  onClose,
}: {
  entries: VisitPhotoEntry[];
  /** Det bilderna kommer från, i bestämd form. */
  source?: "besöket" | "stället";
  /** Bilden som visas när lagret öppnas. Null när det är stängt. */
  openIndex: number | null;
  onClose: () => void;
}) {
  const { state, mode, deleteVisitPhoto, submitting } = useStore();
  const [index, setIndex] = React.useState(0);
  // Bilden ligger kvar medan frågan tonas bort, så att texten inte byts ut på vägen.
  const [pendingDelete, setPendingDelete] = React.useState<VisitPhotoEntry | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [shareEntry, setShareEntry] = React.useState<VisitPhotoEntry | null>(null);
  const [busy, setBusy] = React.useState(false);
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const open = openIndex != null && entries.length > 0;

  // Telefonens bakåtknapp stänger bilden, eller det som ligger ovanpå den,
  // och lämnar besöket öppet.
  useFlowHistory({ open, onSystemBack: () => void dismissLayerAbove(null) });

  const groupArchived = state.group.lifecycleStatus === "archived";
  const currentRole = state.members.find((member) => member.id === state.currentUserId)?.role;
  const impact = useVisitContentImpact(
    mode === "live" && deleteOpen,
    pendingDelete?.visit.id ?? "",
    state.group.id,
    pendingDelete?.photo.uploadedBy,
  );

  const show = React.useCallback((next: number) => {
    const scroller = scrollerRef.current;
    setIndex(next);
    scroller?.scrollTo({ left: next * scroller.clientWidth, behavior: "auto" });
  }, []);

  React.useEffect(() => {
    if (openIndex == null) return;
    setIndex(openIndex);
    const frame = window.requestAnimationFrame(() => show(openIndex));
    return () => window.cancelAnimationFrame(frame);
  }, [openIndex, show]);

  // En borttagen bild lämnar lagret på närmaste bild som finns kvar.
  React.useEffect(() => {
    if (openIndex == null) return;
    if (entries.length === 0) onClose();
    else if (index > entries.length - 1) show(entries.length - 1);
  }, [index, onClose, openIndex, entries.length, show]);

  const ownerOf = (entry: VisitPhotoEntry | null | undefined) =>
    entry?.people.find((person) => person.id === entry.photo.uploadedBy);
  const current = entries[Math.min(index, entries.length - 1)];
  const owner = ownerOf(current);
  const own = current?.photo.uploadedBy === state.currentUserId;
  const canRemove =
    Boolean(current) &&
    canDeleteVisitPhoto(
      current.visit,
      current.photo.uploadedBy,
      state.currentUserId,
      currentRole,
      groupArchived,
    );
  const canShare = own && mode === "live" && !groupArchived && Boolean(current?.photo.revision);
  const position = [
    current?.caption,
    entries.length > 1 ? `${index + 1} av ${entries.length}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const pendingOwn = pendingDelete?.photo.uploadedBy === state.currentUserId;
  const pendingOwner = possessiveName(ownerOf(pendingDelete)?.name ?? "deltagaren");

  async function remove(target: VisitPhotoEntry) {
    if (busy || submitting) return;
    setBusy(true);
    try {
      await deleteVisitPhoto(target.visit.id, photoKey(target.photo));
      toast.success(
        target.photo.uploadedBy === state.currentUserId
          ? "Din bild är borttagen."
          : "Bilden är borttagen.",
      );
      setDeleteOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte ta bort bilden.");
    } finally {
      setBusy(false);
    }
  }

  const round =
    "h-11 w-11 shrink-0 rounded-full bg-secondary text-foreground hover:bg-secondary/80 disabled:opacity-30";

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
        <DialogContent
          className={cn(
            "dark inset-0 top-0 left-0 flex h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0 text-foreground sm:max-h-none sm:rounded-none sm:p-0",
            "[&>button:last-child]:top-[max(0.5rem,env(safe-area-inset-top))] [&>button:last-child]:right-2 [&>button:last-child]:grid [&>button:last-child]:h-11 [&>button:last-child]:w-11 [&>button:last-child]:place-items-center [&>button:last-child]:rounded-full [&>button:last-child]:opacity-100 [&>button:last-child>svg]:h-5 [&>button:last-child>svg]:w-5",
          )}
        >
          <div className="flex min-h-15 shrink-0 items-center pt-[env(safe-area-inset-top)] pr-26 pl-4">
            <DialogTitle className="font-display text-lg font-semibold">
              {entries.length === 1 ? `Bild från ${source}` : `Bilder från ${source}`}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {entries.length === 1
                ? "En bild."
                : `${entries.length} bilder. Svep för att bläddra.`}
            </DialogDescription>
          </div>
          {canShare || canRemove ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute top-[max(0.5rem,env(safe-area-inset-top))] right-13 h-11 w-11 rounded-full"
                  disabled={busy || submitting}
                  aria-label={
                    own
                      ? "Fler alternativ för din bild"
                      : `Fler bildalternativ för ${owner?.name ?? "deltagaren"}`
                  }
                >
                  <MoreHorizontal className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canShare ? (
                  <DropdownMenuItem onSelect={() => setShareEntry(current)}>
                    <Share2 className="h-4 w-4" />
                    Dela din bild
                  </DropdownMenuItem>
                ) : null}
                {canRemove ? (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => {
                      setPendingDelete(current);
                      setDeleteOpen(true);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    {own ? "Ta bort din bild" : "Ta bort bild"}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}

          <div
            ref={scrollerRef}
            role="group"
            aria-label="Bläddra bland bilderna"
            tabIndex={0}
            onScroll={(event) => {
              const { clientWidth, scrollLeft } = event.currentTarget;
              if (clientWidth) setIndex(Math.round(scrollLeft / clientWidth));
            }}
            className="flex min-h-0 flex-1 snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overflow-y-hidden overscroll-x-contain outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-scrollbar]:hidden"
          >
            {entries.map((entry) => {
              const person = ownerOf(entry);
              const comment = person?.review?.commentVisible
                ? person.review.comment?.trim()
                : undefined;
              return (
                <figure
                  key={`${entry.visit.id}:${photoKey(entry.photo)}`}
                  className="flex h-full w-full shrink-0 snap-center flex-col items-center justify-center"
                >
                  {entry.photo.url ? (
                    <img
                      src={entry.photo.url}
                      loading="lazy"
                      alt={person ? `Bild från ${person.name}` : "Bild från besöket"}
                      className="max-h-full min-h-0 max-w-full object-contain"
                    />
                  ) : (
                    <MissingVisitPhoto />
                  )}
                  {comment ? <PhotoComment comment={comment} /> : null}
                </figure>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {entries.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={round}
                aria-label="Föregående bild"
                disabled={index <= 0}
                onClick={() => show(index - 1)}
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
            ) : null}
            <div
              aria-live="polite"
              className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 text-sm"
            >
              {owner ? (
                <MemberAvatar member={{ ...owner, avatar: owner.avatar ?? "🙂" }} size={28} />
              ) : null}
              <span
                className={cn(
                  "flex min-w-0",
                  // Med datum räcker en rad inte på smala skärmar.
                  current?.caption ? "flex-col leading-snug" : "items-center gap-2",
                )}
              >
                {owner ? (
                  <span className="min-w-0 truncate font-medium">{visitPhotoLabel(owner)}</span>
                ) : null}
                {position ? (
                  <span className="shrink-0 text-muted-foreground tabular-nums">{position}</span>
                ) : null}
              </span>
            </div>
            {entries.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={round}
                aria-label="Nästa bild"
                disabled={index >= entries.length - 1}
                onClick={() => show(index + 1)}
              >
                <ChevronRight className="h-5 w-5" />
              </Button>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteOpen}
        onOpenChange={(next) => {
          if (!next && !busy) setDeleteOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingOwn ? "Ta bort din bild?" : `Ta bort ${pendingOwner} bild?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {impact?.impact?.photoSharedElsewhere || (mode === "live" && !impact?.impact)
                ? "Bilden tas bort från alla grupper där den visas. Det går inte att ångra."
                : pendingOwn
                  ? "Bilden försvinner från det här besöket för gruppen. Det går inte att ångra."
                  : "Bilden försvinner från besöket för hela gruppen. Det går inte att ångra."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Avbryt</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy || !pendingDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                if (pendingDelete) void remove(pendingDelete);
              }}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Ta bort bild
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ShareOwnVisitPhotoDialog
        photo={shareEntry?.photo}
        visitId={shareEntry?.visit.id ?? ""}
        currentGroupId={state.group.id}
        open={shareEntry != null}
        onOpenChange={(next) => {
          if (!next) setShareEntry(null);
        }}
        onShared={() => {
          window.dispatchEvent(new Event("matrundan:reload"));
        }}
      />
    </>
  );
}
