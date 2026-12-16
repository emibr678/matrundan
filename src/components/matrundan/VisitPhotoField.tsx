import * as React from "react";
import { ImagePlus, Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { Visit, VisitPhoto } from "@/lib/matrundan/types";
import {
  getOwnVisitPhotos,
  photoKey,
  prepareVisitPhoto,
  type PhotoChange,
} from "@/lib/matrundan/visit-photo";

import type { Draft } from "./usePhotoDraft";
function Preview({ blob }: { blob: Blob }) {
  const [url, set] = React.useState<string>();
  React.useEffect(() => {
    const u = URL.createObjectURL(blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return <img alt="Vald bild" className="aspect-square w-full rounded-xl object-cover" src={url} />;
}

export function VisitPhotoField({
  draft,
  visit,
  userId,
  disabled,
  detail = false,
  replaceKey,
  onReplaceDone,
  allowRemove = false,
}: {
  draft: Draft;
  visit?: Visit;
  userId: string;
  disabled: boolean;
  detail?: boolean;
  replaceKey?: string;
  onReplaceDone?: () => void;
  allowRemove?: boolean;
}) {
  const own = visit ? getOwnVisitPhotos(visit, userId) : [];
  const { changes, set, preparing, setPreparing, generation } = draft;
  const [error, setError] = React.useState("");
  const input = React.useRef<HTMLInputElement>(null);
  const target = React.useRef<string | undefined>(undefined);
  const count = own.length + changes.filter((t) => "prepared" in t && !t.replace).length;
  const showTiles = detail ? changes.length > 0 : count > 0;
  const locked = disabled || preparing;
  function pick(key?: string) {
    target.current = key;
    if (input.current) {
      input.current.multiple = !key;
      input.current.click();
    }
  }
  React.useEffect(() => {
    if (replaceKey) {
      pick(replaceKey);
      onReplaceDone?.();
    }
  }, [replaceKey, onReplaceDone]);
  async function choose(files: File[]) {
    const replace = target.current;
    const limit = replace ? 1 : 3 - count;
    if (!files.length) return;
    if (files.length > limit) {
      setError("Du kan välja högst " + limit + " till. Inga nya bilder lades till.");
      return;
    }
    const batch = ++generation.current;
    setPreparing(true);
    setError("");
    const errors: string[] = [];
    for (const file of files) {
      try {
        const prepared = await prepareVisitPhoto(file);
        if (batch !== generation.current) return;
        set((prev) => [...prev, { prepared, replace }]);
      } catch (e) {
        errors.push(
          file.name + ": " + (e instanceof Error ? e.message : "Bilden kunde inte läsas."),
        );
      }
      if (batch !== generation.current) return;
    }
    setError(errors.join(" "));
    setPreparing(false);
  }
  if (visit && (visit.linkType === "shared" || !visit.participantIds.includes(userId))) return null;
  function undo(change: PhotoChange) {
    set((prev) => prev.filter((item) => item !== change));
    setError("");
  }
  function tile(photo: VisitPhoto | undefined, change: PhotoChange | undefined, index: number) {
    const key = photo && photoKey(photo);
    const removed = change && "remove" in change;
    return (
      <div key={key ?? "new" + index} className="relative min-w-0">
        {change && !removed ? (
          <Preview blob={change.prepared.blob} />
        ) : photo?.url ? (
          <img
            className={
              "aspect-square w-full rounded-xl object-cover " + (removed ? "opacity-40" : "")
            }
            src={photo.url}
            alt={"Din bild " + (index + 1)}
          />
        ) : (
          <div className="aspect-square rounded-xl bg-muted" />
        )}
        {change ? (
          <button
            type="button"
            className={
              key
                ? "min-h-11 w-full text-sm font-medium"
                : "absolute right-0 top-0 grid size-11 place-items-center"
            }
            disabled={locked}
            onClick={() => undo(change)}
            aria-label={(key ? "Ångra ändring av bild " : "Ta bort vald bild ") + (index + 1)}
          >
            {key ? (
              removed ? (
                "Ångra borttagning"
              ) : (
                "Ångra byte"
              )
            ) : (
              <X className="size-7 rounded-full bg-black/70 p-1 text-white" />
            )}
          </button>
        ) : key ? (
          <>
            <button
              type="button"
              className="min-h-11 w-full text-sm font-medium"
              disabled={locked}
              onClick={() => pick(key)}
              aria-label={"Byt bild " + (index + 1)}
            >
              Byt
            </button>
            {allowRemove ? (
              <button
                className="absolute right-0 top-0 grid size-11 place-items-center"
                type="button"
                aria-label={"Ta bort bild " + (index + 1)}
                disabled={locked}
                onClick={() => set((prev) => [...prev, { remove: key }])}
              >
                <X className="size-7 rounded-full bg-black/70 p-1 text-white" />
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-2">
      <input
        className="hidden"
        ref={input}
        type="file"
        multiple
        accept="image/*"
        disabled={locked}
        aria-label="Välj bild från besöket"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          void choose(files);
        }}
      />
      {!showTiles && count < 3 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            className="min-h-11"
            variant={detail ? "ghost" : "outline"}
            disabled={locked}
            onClick={() => pick()}
          >
            {detail ? <Plus className="size-4" /> : <ImagePlus className="size-4" />}
            {detail ? "Lägg till bild" : "Lägg till bilder"}
          </Button>
          {!detail && !preparing ? (
            <span className="text-xs text-muted-foreground">Frivilligt · max 3</span>
          ) : null}
        </div>
      ) : null}
      {preparing ? (
        <span role="status" className="text-xs text-muted-foreground">
          Förbereder…
        </span>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive [overflow-wrap:anywhere]">
          {error}
        </p>
      ) : null}
      {showTiles ? (
        <div className="grid grid-cols-3 gap-2">
          {!detail &&
            own.map((photo, i) =>
              tile(
                photo,
                changes.find((t) => ("remove" in t ? t.remove : t.replace) === photoKey(photo)),
                i,
              ),
            )}
          {changes
            .filter((t) => "prepared" in t && (detail || !t.replace))
            .map((t, i) =>
              tile(
                "prepared" in t ? own.find((p) => photoKey(p) === t.replace) : undefined,
                t,
                i + own.length,
              ),
            )}
          {count < 3 ? (
            <button
              type="button"
              aria-label="Lägg till fler bilder"
              disabled={locked}
              onClick={() => pick()}
              className="grid aspect-square w-full self-start place-items-center rounded-xl border-2 border-dashed border-muted-foreground/50 text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <Plus className="size-6" />
            </button>
          ) : null}
        </div>
      ) : null}
      {changes.some((t) => "prepared" in t && t.replace) ? (
        <p className="text-xs text-muted-foreground">
          Den nya bilden visas i alla grupper där du har delat bilden.
        </p>
      ) : null}
      {changes.some((t) => "remove" in t) ? (
        <p className="text-xs text-muted-foreground">
          När du sparar tas den markerade bilden bort överallt där den visas.
        </p>
      ) : null}
    </div>
  );
}
