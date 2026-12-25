import { formatRecentDate } from "./recent-visits";
import type { Visit, VisitParticipant, VisitPhoto } from "./types";
import { getVisitPeople, type VisitPerson } from "./visit-people";

export interface PlacePhoto {
  visit: Visit;
  photo: VisitPhoto;
  people: VisitPerson[];
  /** När besöket var, till exempel "För 2 veckor sedan". */
  caption: string;
}

/**
 * Gruppens bilder av ett ställe: senaste besöket först och inom besöket samma
 * ordning som på besökets sida. Bara bilder som redan följer med besöken.
 */
export function getPlacePhotos(
  visits: Visit[],
  participantsOf: (visit: Visit) => VisitParticipant[],
  currentUserId: string,
  now = new Date(),
): PlacePhoto[] {
  return [...visits]
    .sort((left, right) => right.date.localeCompare(left.date))
    .flatMap((visit) => {
      const { people, photos } = getVisitPeople(visit, participantsOf(visit), currentUserId);
      const caption = formatRecentDate(visit.date, now);
      return photos.map((photo) => ({ visit, photo, people, caption }));
    });
}
