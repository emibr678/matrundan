import { VisitPhotoField } from "./VisitPhotoField";
import { usePhotoDraft, saveDraft, reportPhotoErrors } from "./usePhotoDraft";
import * as React from "react";
import { ImagePlus, Loader2, MoreHorizontal, Save, Share2, Trash2, X } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useStore } from "@/lib/matrundan/store";
import type { Visit, VisitPhoto } from "@/lib/matrundan/types";
import { MemberAvatar } from "./MemberAvatar";
import { useVisitContentImpact } from "./useVisitContentImpact";
import { ShareOwnVisitPhotoDialog } from "./ShareOwnVisitPhotoDialog";
import {
  canAddOrReplaceVisitPhoto,
  canDeleteVisitPhoto,
  photoKey,
  getVisitPhotos,
} from "@/lib/matrundan/visit-photo";

function photoOwner(
  visit: Visit,
  photo: VisitPhoto,
  memberById: ReturnType<typeof useStore>["memberById"],
) {
  const participant = visit.participants?.find((item) => item.id === photo.uploadedBy);
  const member = memberById(photo.uploadedBy);
  return {
    name: participant?.name ?? member?.name ?? "Deltagare",
    avatar: participant?.avatar ?? member?.avatar ?? "🙂",
    avatarImage: participant?.avatarImage ?? member?.avatarImage ?? null,
  };
}

function OwnerBadge({
  name,
  avatar,
  avatarImage,
  own,
}: {
  name: string;
  avatar?: string | null;
  avatarImage?: string | null;
  own: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <MemberAvatar member={{ name, avatar, avatarImage }} size={28} />
      <span className="min-w-0 truncate text-xs font-medium">
        {name}
        {own ? <span className="font-normal text-muted-foreground"> · Din bild</span> : null}
      </span>
    </div>
  );
}

function GalleryImage({
  photo,
  alt,
  count,
  index,
  onOpen,
}: {
  photo: VisitPhoto;
  alt: string;
  count: number;
  index: number;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="relative block w-full overflow-hidden rounded-2xl border border-border/70 bg-muted text-left focus:outline-none focus:ring-2 focus:ring-ring"
      aria-label={`Öppna ${alt.slice(0, 1).toLocaleLowerCase("sv-SE")}${alt.slice(1)}`}
    >
      {photo.url ? (
        <img src={photo.url} alt={alt} className="aspect-[4/3] w-full object-cover" />
      ) : (
        <div className="grid aspect-[4/3] w-full place-items-center px-4 text-center text-sm text-muted-foreground">
          Bilden kunde inte visas.
        </div>
      )}
      {count > 1 ? (
        <span className="absolute bottom-2 right-2 rounded-full bg-background/85 px-2 py-1 text-[11px] font-medium shadow-sm backdrop-blur">
          {index + 1} / {count}
        </span>
      ) : null}
    </button>
  );
}

export function VisitPhotoManager({ visit }: { visit: Visit }) {
  const { state, mode, memberById, saveVisitPhoto, deleteVisitPhoto, submitting } = useStore();
  const draft = usePhotoDraft(state.group.id + visit.id + state.currentUserId);
  const [replaceKey, setReplaceKey] = React.useState<string>();
  const [selectedPhoto, setSelectedPhoto] = React.useState<VisitPhoto>();
  const galleryRef = React.useRef<HTMLDivElement>(null);
  const stripRef = React.useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const viewerRef = React.useRef<HTMLDivElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [viewerOpen, setViewerOpen] = React.useState(false);
  const [viewerIndex, setViewerIndex] = React.useState(0);
  const [pendingDeletePhoto, setPendingDeletePhoto] = React.useState<VisitPhoto | null>(null);
  const [shareOwnPhotoOpen, setShareOwnPhotoOpen] = React.useState(false);

  const photos = getVisitPhotos(visit);
  const galleryPhotos = photos;
  const pendingDeleteOwner = pendingDeletePhoto
    ? photoOwner(visit, pendingDeletePhoto, memberById).name
    : "deltagaren";
  const currentRole = state.members.find((member) => member.id === state.currentUserId)?.role;
  const groupArchived = state.group.lifecycleStatus === "archived";
  const canContribute = canAddOrReplaceVisitPhoto(
    visit,
    state.currentUserId,
    currentRole,
    groupArchived,
  );
  const deleteImpact = useVisitContentImpact(
    mode === "live" && Boolean(pendingDeletePhoto),
    visit.id,
    state.group.id,
    pendingDeletePhoto?.uploadedBy,
  );
  const disabled = busy || submitting || draft.preparing;
  React.useEffect(() => {
    if (!viewerOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const container = viewerRef.current;
      const target = container?.children.item(viewerIndex) as HTMLElement | null;
      if (!container || !target) return;
      container.scrollTo({
        left: target.offsetLeft - container.offsetLeft,
        behavior: "auto",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [viewerIndex, viewerOpen]);

  const showStrip = galleryPhotos.length > 3;
  function syncGallery() {
    const gallery = galleryRef.current;
    const second = gallery?.children.item(1) as HTMLElement | null;
    const first = gallery?.children.item(0) as HTMLElement | null;
    if (!first || !second || !gallery) return;
    const step = second.offsetLeft - first.offsetLeft;
    if (step > 0)
      setActiveIndex(
        Math.max(0, Math.min(gallery.children.length - 1, Math.round(gallery.scrollLeft / step))),
      );
  }
  React.useEffect(() => {
    if (showStrip) syncGallery();
  }, [showStrip, galleryPhotos.length, visit.id]);
  React.useEffect(() => {
    const strip = stripRef.current;
    const item = strip?.children.item(activeIndex) as HTMLElement | null;
    if (!strip || !item) return;
    const left = item.offsetLeft;
    const right = left + item.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left;
    else if (right > strip.scrollLeft + strip.clientWidth)
      strip.scrollLeft = right - strip.clientWidth;
  }, [activeIndex, showStrip]);

  if (photos.length === 0 && !canContribute) return null;

  async function save() {
    if (disabled || !canContribute) return;
    setBusy(true);
    try {
      const result = await saveDraft(draft, visit, saveVisitPhoto);
      if (!reportPhotoErrors(result, "")) toast.success("Dina bilder har sparats.");
    } finally {
      setBusy(false);
    }
  }
  async function remove(photo: VisitPhoto) {
    if (disabled) return;
    const allowed = canDeleteVisitPhoto(
      visit,
      photo.uploadedBy,
      state.currentUserId,
      currentRole,
      groupArchived,
    );
    if (!allowed) return;

    setBusy(true);
    try {
      await deleteVisitPhoto(visit.id, photoKey(photo));

      toast.success(
        photo.uploadedBy === state.currentUserId
          ? "Din bild är borttagen."
          : "Bilden är borttagen.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte ta bort bilden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`visit-photos-${visit.id}`} className="min-w-0">
      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <h3 id={`visit-photos-${visit.id}`} className="text-sm font-medium">
          {galleryPhotos.length === 1 ? "Bild från besöket" : "Bilder från besöket"}
        </h3>
      </div>
      {galleryPhotos.length > 0 ? (
        <div className="min-w-0">
          <div
            ref={galleryRef}
            onScroll={showStrip ? syncGallery : undefined}
            className={
              galleryPhotos.length > 1
                ? "flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1"
                : "block"
            }
            aria-label={galleryPhotos.length > 1 ? "Bilder från besöket" : undefined}
          >
            {galleryPhotos.map((photo, index) => {
              const owner = photoOwner(visit, photo, memberById);
              const own = photo.uploadedBy === state.currentUserId;

              const canRemove = canDeleteVisitPhoto(
                visit,
                photo.uploadedBy,
                state.currentUserId,
                currentRole,
                groupArchived,
              );
              const canShareOwnPhoto = own && mode === "live" && !groupArchived && !!photo.revision;
              return (
                <div
                  key={photoKey(photo)}
                  role="group"
                  aria-label={`Bild från ${owner.name}${own ? ", din bild" : ""}`}
                  className={galleryPhotos.length > 1 ? "w-full shrink-0 snap-center" : "w-full"}
                >
                  <GalleryImage
                    photo={photo}
                    alt={`Bild från ${owner.name}`}
                    count={galleryPhotos.length}
                    index={index}
                    onOpen={() => {
                      setViewerIndex(index);
                      setViewerOpen(true);
                    }}
                  />
                  <div className="mt-2 flex min-h-9 items-center justify-between gap-2 px-1">
                    <OwnerBadge {...owner} own={own} />
                    {!draft.changes.length &&
                    (canRemove || (own && canContribute) || canShareOwnPhoto) ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 shrink-0 text-muted-foreground"
                            disabled={disabled}
                            aria-label={
                              own
                                ? "Fler alternativ för din bild"
                                : `Fler bildalternativ för ${owner.name}`
                            }
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {own && canContribute ? (
                            <DropdownMenuItem onSelect={() => setReplaceKey(photoKey(photo))}>
                              <ImagePlus className="h-4 w-4" />
                              Byt bild
                            </DropdownMenuItem>
                          ) : null}
                          {canShareOwnPhoto ? (
                            <DropdownMenuItem
                              onSelect={() => {
                                setSelectedPhoto(photo);
                                setShareOwnPhotoOpen(true);
                              }}
                            >
                              <Share2 className="h-4 w-4" />
                              Dela din bild
                            </DropdownMenuItem>
                          ) : null}
                          {canRemove ? (
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onSelect={() => setPendingDeletePhoto(photo)}
                            >
                              <Trash2 className="h-4 w-4" />
                              {own ? "Ta bort din bild" : "Ta bort bild"}
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
          {showStrip ? (
            <div
              ref={stripRef}
              role="group"
              aria-label="Välj bild från besöket"
              className="relative flex gap-1 overflow-x-auto py-1"
            >
              {galleryPhotos.map((photo, index) => (
                <button
                  key={photoKey(photo)}
                  type="button"
                  aria-label={`Visa bild ${index + 1} från ${photoOwner(visit, photo, memberById).name}`}
                  aria-current={activeIndex === index ? "true" : undefined}
                  className="size-11 shrink-0 rounded-xl border-2 border-transparent p-0.5 aria-current:border-primary focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => {
                    const gallery = galleryRef.current;
                    const first = gallery?.children.item(0) as HTMLElement | null;
                    const item = gallery?.children.item(index) as HTMLElement | null;
                    if (gallery && item && first)
                      gallery.scrollLeft = item.offsetLeft - first.offsetLeft;
                  }}
                >
                  {photo.url ? (
                    <img alt="" src={photo.url} className="size-full rounded-lg object-cover" />
                  ) : (
                    <span className="grid size-full place-items-center rounded-lg bg-muted text-xs">
                      {index + 1}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {canContribute ? (
        <div className="space-y-2">
          <VisitPhotoField
            detail
            draft={draft}
            visit={visit}
            userId={state.currentUserId}
            disabled={disabled}
            replaceKey={replaceKey}
            onReplaceDone={() => setReplaceKey(undefined)}
          />
          {draft.changes.length ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" disabled={disabled} onClick={draft.reset}>
                <X />
                Avbryt
              </Button>
              <Button disabled={disabled} onClick={() => void save()}>
                {busy ? <Loader2 className="animate-spin" /> : <Save />}Spara{" "}
                {draft.changes.length === 1 ? "bild" : "bilder"}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <AlertDialog
        open={pendingDeletePhoto != null}
        onOpenChange={(open) => {
          if (!open && !busy) setPendingDeletePhoto(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDeletePhoto?.uploadedBy === state.currentUserId
                ? "Ta bort din bild?"
                : `Ta bort ${pendingDeleteOwner}s bild?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteImpact?.impact?.photoSharedElsewhere ||
              (mode === "live" && !deleteImpact?.impact)
                ? "Bilden tas bort från alla grupper där den visas. Det går inte att ångra."
                : pendingDeletePhoto?.uploadedBy === state.currentUserId
                  ? "Bilden försvinner från det här besöket för gruppen. Det går inte att ångra."
                  : `Du tar bort en bild som ${pendingDeleteOwner} har lagt till. Bilden försvinner från besöket för hela gruppen och det går inte att ångra.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Avbryt</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy || !pendingDeletePhoto}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                const target = pendingDeletePhoto;
                if (!target) return;
                void remove(target).then(() => setPendingDeletePhoto(null));
              }}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Ta bort bild
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ShareOwnVisitPhotoDialog
        photo={selectedPhoto}
        visitId={visit.id}
        currentGroupId={state.group.id}
        open={shareOwnPhotoOpen}
        onOpenChange={setShareOwnPhotoOpen}
        onShared={() => {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("matrundan:reload"));
          }
        }}
      />

      <Dialog open={viewerOpen} onOpenChange={setViewerOpen}>
        <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Bilder från besöket</DialogTitle>
            <DialogDescription>
              {galleryPhotos.length > 1
                ? galleryPhotos.length + " bilder från besöket."
                : "Bild från det gemensamma besöket."}
            </DialogDescription>
          </DialogHeader>
          <div ref={viewerRef} className="flex snap-x snap-mandatory gap-3 overflow-x-auto">
            {galleryPhotos.map((photo, index) => {
              const owner = photoOwner(visit, photo, memberById);
              return (
                <div key={photoKey(photo)} className="w-full shrink-0 snap-center">
                  <div className="overflow-hidden rounded-2xl bg-muted">
                    {photo.url ? (
                      <img
                        src={photo.url}
                        alt={`Bild från ${owner.name}`}
                        className="max-h-[68vh] w-full object-contain"
                      />
                    ) : (
                      <div className="grid min-h-64 place-items-center px-4 text-center text-sm text-muted-foreground">
                        Bilden kunde inte visas.
                      </div>
                    )}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 px-1">
                    <OwnerBadge {...owner} own={photo.uploadedBy === state.currentUserId} />
                    {galleryPhotos.length > 1 ? (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {index + 1} / {galleryPhotos.length}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
