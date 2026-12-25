import * as React from "react";

import { PhotoCarousel } from "./PhotoCarousel";
import { VisitPhotoViewer } from "./VisitPhotoViewer";
import type { PlacePhoto } from "@/lib/matrundan/place-photos";
import { visitPhotoLabel } from "@/lib/matrundan/visit-people";
import { photoKey } from "@/lib/matrundan/visit-photo";

/** Gruppens bilder av stället överst på sidan. Ett tryck visar bilden stort. */
export function PlacePhotos({ photos }: { photos: PlacePhoto[] }) {
  const [openIndex, setOpenIndex] = React.useState<number | null>(null);
  const close = React.useCallback(() => setOpenIndex(null), []);

  return (
    <>
      {photos.length > 0 ? (
        <PhotoCarousel
          label="Gruppens bilder av stället"
          items={photos.map(({ visit, photo, people }) => ({
            key: `${visit.id}:${photoKey(photo)}`,
            url: photo.url,
            label: visitPhotoLabel(people.find((person) => person.id === photo.uploadedBy)),
          }))}
          countAt="bottom"
          itemClassName="sm:aspect-[3/1]"
          onOpen={setOpenIndex}
        />
      ) : null}
      <VisitPhotoViewer entries={photos} source="stället" openIndex={openIndex} onClose={close} />
    </>
  );
}
