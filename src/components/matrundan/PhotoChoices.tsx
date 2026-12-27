import * as React from "react";
import { Check } from "lucide-react";
import { createDeliveredVisitPhotoUrls } from "@/lib/matrundan/visit-photo";
import type { PhotoChoice, VisitShareTarget } from "@/lib/matrundan/live-sharing";
import { joinSwedishList } from "@/lib/matrundan/visit-registration-flow";

function Choice({
  photo,
  index,
  selected,
  disabled,
  toggle,
}: {
  photo: PhotoChoice;
  index: number;
  selected: boolean;
  disabled: boolean;
  toggle: () => void;
}) {
  const [url, setUrl] = React.useState<string>();
  React.useEffect(() => {
    const controller = new AbortController();
    const owned: string[] = [];
    const token = photo.deliveryToken;
    void createDeliveredVisitPhotoUrls([token], {
      signal: controller.signal,
      ownUrl: (value) => owned.push(value),
    })
      .then((urls) => {
        if (!controller.signal.aborted) setUrl(urls.get(token));
      })
      .catch(() => {});
    return () => {
      controller.abort();
      owned.forEach((value) => URL.revokeObjectURL(value));
    };
  }, [photo.deliveryToken]);
  return (
    <button
      type="button"
      className={
        "relative aspect-square min-w-0 overflow-hidden rounded-xl border-2 text-xs " +
        (selected ? "border-primary" : "border-transparent opacity-60")
      }
      disabled={disabled}
      aria-pressed={selected}
      aria-label={"Dela bild " + (index + 1)}
      onClick={toggle}
    >
      {url ? <img alt="" className="size-full object-cover" src={url} /> : "Bild " + (index + 1)}
      {selected ? (
        <Check className="absolute right-1 top-1 size-5 rounded-full bg-primary p-0.5 text-primary-foreground" />
      ) : null}
    </button>
  );
}
export function PhotoChoices({
  photos,
  selected,
  onChange,
  disabled,
  targets = [],
}: {
  photos: PhotoChoice[];
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled: boolean;
  targets?: VisitShareTarget[];
}) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {photos.map((p, i) => (
          <Choice
            key={p.revision}
            photo={p}
            index={i}
            selected={selected.includes(p.revision)}
            disabled={disabled}
            toggle={() =>
              onChange(
                selected.includes(p.revision)
                  ? selected.filter((id) => id !== p.revision)
                  : [...selected, p.revision],
              )
            }
          />
        ))}
      </div>
      {targets.map((t) => {
        const shared = t.ownPhotos.flatMap((p, i) => (p.shared ? [i + 1] : []));
        return shared.length ? (
          <p key={t.groupId} className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            Bild {joinSwedishList(shared.map(String))} finns redan i {t.name}.
          </p>
        ) : null;
      })}
    </div>
  );
}
