import type { Member, Visit, VisitParticipant } from "./types";

/**
 * Deltagare som visas för ett besök i gruppen. Serverns deltagarlista
 * (inklusive gäster och tidigare medlemmar) används när den finns; äldre
 * klientdata faller tillbaka på gruppens medlemmar via participantIds.
 */
export function visitDisplayParticipants(
  visit: Pick<Visit, "participants" | "participantIds">,
  memberById: (memberId: string) => Pick<Member, "name" | "avatar" | "avatarImage"> | undefined,
): VisitParticipant[] {
  if (visit.participants && visit.participants.length > 0) return visit.participants;
  return visit.participantIds.map((participantId) => {
    const member = memberById(participantId);
    return {
      id: participantId,
      name: member?.name ?? "Okänd",
      avatar: member?.avatar ?? null,
      avatarImage: member?.avatarImage ?? null,
      status: "active" as const,
    };
  });
}
