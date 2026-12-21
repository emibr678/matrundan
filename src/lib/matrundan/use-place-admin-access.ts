import { useSession } from "./session";
import { useStore } from "./store";
import type { Place } from "./types";

/**
 * Vem som kan öppna gruppens uppgifter om stället. Medlemmar ändrar ett ställe
 * i gruppens lista; ägare och administratörer kan även öppna ett borttaget
 * ställe för att lägga tillbaka det. Inget i en arkiverad grupp eller i den
 * skrivskyddade exempelgruppen.
 */
export function usePlaceAdminAccess(place: Pick<Place, "collectionStatus">) {
  const { activeGroupRole } = useSession();
  const { state, demoReadOnly } = useStore();
  const canEdit =
    activeGroupRole === "owner" || activeGroupRole === "admin" || activeGroupRole === "member";
  const canAdmin = activeGroupRole === "owner" || activeGroupRole === "admin";
  const groupArchived = state.group.lifecycleStatus === "archived";
  const placeRemoved = place.collectionStatus === "archived";
  const canOpen = canEdit && !groupArchived && !demoReadOnly && (!placeRemoved || canAdmin);
  return { canOpen, canAdmin };
}
