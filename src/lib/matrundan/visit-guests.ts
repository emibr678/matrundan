export const MAX_VISIT_GUESTS = 10;

export function normalizeGuestName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** Felet som visas när en gäst inte kan läggas till, annars null. */
export function guestNameError(name: string, currentGuestCount: number): string | null {
  if (!name) return "Skriv gästens namn.";
  if (name.length > 60) return "Gästnamnet får vara högst 60 tecken.";
  if (currentGuestCount >= MAX_VISIT_GUESTS) return "Högst 10 gäster kan läggas till.";
  return null;
}
