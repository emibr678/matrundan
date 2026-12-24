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
import { possessiveName, type VisitPerson } from "@/lib/matrundan/visit-people";
import { canDeleteVisitPhoto, photoKey } from "@/lib/matrundan/visit-photo";
import { cn } from "@/lib/utils";

import { MemberAvatar } from "./MemberAvatar";
import { ShareOwnVisitPhotoDialog } from "./ShareOwnVisitPhotoDialog";
import { useVisitContentImpact } from "./useVisitContentImpact";

/**
 * Besökets bilder i stort format. Här delas och tas enskilda bilder bort;
 * egna bilder läggs till och byts tillsammans med det egna omdömet.
 */
export function VisitPhotoViewer({
  visit,
  photos,
  people,
  openIndex,
  onClose,
}: {
  visit: Visit;
  photos: VisitPhoto[];
  people: VisitPerson[];
  /** Bilden som visas när lagret öppnas. Null när det är stängt. */
  openIndex: number | null;
  onClose: () => void;
}) {
  const { state, mode, deleteVisitPhoto, submitting } = useStore();
  const [index, setIndex] = React.useState(0);
  // Bilden ligger kvar medan frågan tonas bort, så att texten inte byts ut på vägen.
  const [pendingDelete, setPendingDelete] = React.useState<VisitPhoto | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [sharePhoto, setSharePhoto] = React.useState<VisitPhoto | null>(null);
  const [busy, setBusy] = React.useState(false);
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const open = openIndex != null && photos.length > 0;

  // Telefonens bakåtknapp stänger bilden, eller det som ligger ovanpå den,
  // och lämnar besöket öppet.
  useFlowHistory({ open, onSystemBack: () => void dismissLayerAbove(null) });

  const groupArchived = state.group.lifecycleStatus === "archived";
  const currentRole = state.members.find((member) => member.id === state.currentUserId)?.role;
  const impact = useVisitContentImpact(
    mode === "live" && deleteOpen,
    visit.id,
    state.group.id,
    pendingDelete?.uploadedBy,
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
    if (photos.length === 0) onClose();
    else if (index > photos.length - 1) show(photos.length - 1);
  }, [index, onClose, openIndex, photos.length, show]);

  const personFor = (photo: VisitPhoto | null | undefined) =>
    people.find((person) => person.id === photo?.uploadedBy);
  const photo = photos[Math.min(index, photos.length - 1)];
  const owner = personFor(photo);
  const own = photo?.uploadedBy === state.currentUserId;
  const canRemove =
    Boolean(photo) &&
    canDeleteVisitPhoto(visit, photo.uploadedBy, state.currentUserId, currentRole, groupArchived);
  const canShare = own && mode === "live" && !groupArchived && Boolean(photo?.revision);
  const pendingOwn = pendingDelete?.uploadedBy === state.currentUserId;
  const pendingOwner = possessiveName(personFor(pendingDelete)?.name ?? "deltagaren");

  async function remove(target: VisitPhoto) {
    if (busy || submitting) return;
    setBusy(true);
    try {
      await deleteVisitPhoto(visit.id, photoKey(target));
      toast.success(
        target.uploadedBy === state.currentUserId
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
              {photos.length === 1 ? "Bild från besöket" : "Bilder från besöket"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {photos.length === 1 ? "En bild." : `${photos.length} bilder. Svep för att bläddra.`}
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
                  <DropdownMenuItem onSelect={() => setSharePhoto(photo)}>
                    <Share2 className="h-4 w-4" />
                    Dela din bild
                  </DropdownMenuItem>
                ) : null}
                {canRemove ? (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => {
                      setPendingDelete(photo);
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
            {photos.map((item) => {
              const person = personFor(item);
              return (
                <div
                  key={photoKey(item)}
                  className="grid h-full w-full shrink-0 snap-center place-items-center"
                >
                  {item.url ? (
                    <img
                      src={item.url}
                      alt={person ? `Bild från ${person.name}` : "Bild från besöket"}
                      className="max-h-full min-h-0 max-w-full object-contain"
                    />
                  ) : (
                    <span className="px-4 text-center text-sm text-muted-foreground">
                      Bilden kunde inte visas.
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {photos.length > 1 ? (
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
                <>
                  <MemberAvatar member={{ ...owner, avatar: owner.avatar ?? "🙂" }} size={28} />
                  <span className="min-w-0 truncate font-medium">
                    {own ? "Din bild" : `${possessiveName(owner.name)} bild`}
                  </span>
                </>
              ) : null}
              {photos.length > 1 ? (
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {index + 1} av {photos.length}
                </span>
              ) : null}
            </div>
            {photos.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={round}
                aria-label="Nästa bild"
                disabled={index >= photos.length - 1}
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
        photo={sharePhoto ?? undefined}
        visitId={visit.id}
        currentGroupId={state.group.id}
        open={sharePhoto != null}
        onOpenChange={(next) => {
          if (!next) setSharePhoto(null);
        }}
        onShared={() => {
          window.dispatchEvent(new Event("matrundan:reload"));
        }}
      />
    </>
  );
}
