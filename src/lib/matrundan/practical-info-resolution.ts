import type { OpeningHoursSchedule } from "./opening-hours";

/**
 * En enda regel för vilken webbplats och vilka öppettider en grupp ser, och
 * varifrån de kommer. Används av live, demo och exempelgruppen. Servern har
 * redan avgjort vad frågor och svar har lett till och filtrerat bort allt som kan
 * avslöja en annan grupp; modulen avgör bara företräde och presentation.
 *
 * Ordning per fält:
 *   1. gruppens egen uppgift, när servern säger att det är den som gäller
 *   2. gemensam uppgift från en medlem
 *   3. leverantören (även ett värde som källan sedan tappat, med sitt datum)
 *   4. inget
 */

export type PracticalInfoSourceKind = "group" | "shared" | "provider" | "place" | "none";

export interface ResolvedPracticalField<T> {
  value: T | null;
  kind: PracticalInfoSourceKind;
  /** Datum som visas med källan: kontroll, angivelse eller gruppens ändring. */
  date: string | null;
  /**
   * Vad datumet betyder för en leverantörsuppgift: "confirmed" när källan
   * själv anger ett kontrolldatum, "fetched" när det bara är när Matrundan
   * senast såg värdet i källan.
   */
  dateKind: "confirmed" | "fetched" | null;
  /** Leverantörens värde saknas numera i källan; värdet visas med senast bekräftat datum. */
  missingFromSource: boolean;
  /** Kartkällans värde, som visas när ingen medlem har lagt in något. */
  mapValue: T | null;
}

export interface SharedFactInput<T> {
  value: T;
  enteredAt: string;
}

export interface ProviderInput {
  website: string | null;
  openingHours: OpeningHoursSchedule | null;
  fetchedAt: string | null;
  websiteVerifiedAt?: string | null;
  openingHoursVerifiedAt?: string | null;
  websiteMissingSince?: string | null;
  openingHoursMissingSince?: string | null;
  openingHoursCheckDate?: string | null;
}

export interface PracticalInfoResolutionInput {
  group: {
    website: string | null;
    openingHours: OpeningHoursSchedule | null;
    /** När gruppen senast ändrade respektive fält. En ändring av webbplatsen
     * gör alltså inte gamla öppettider nya. */
    websiteUpdatedAt: string | null;
    openingHoursUpdatedAt: string | null;
  };
  shared: {
    website: SharedFactInput<string> | null;
    openingHours: SharedFactInput<OpeningHoursSchedule> | null;
  };
  provider: ProviderInput | null;
  /** places.website: verifierad kartdata för källkopplade ställen, annars skaparens uppgift. */
  placeWebsite: string | null;
  hasExternalSource: boolean;
}

export interface ResolvedPracticalInfo {
  website: ResolvedPracticalField<string>;
  openingHours: ResolvedPracticalField<OpeningHoursSchedule>;
}

interface Candidate<T> {
  value: T;
  kind: PracticalInfoSourceKind;
  date: string | null;
  dateKind: "confirmed" | "fetched" | null;
  missingFromSource: boolean;
}

function resolveField<T>(
  groupValue: T | null,
  groupDate: string | null,
  shared: SharedFactInput<T> | null,
  provider: Candidate<T> | null,
): ResolvedPracticalField<T> {
  const mapValue = provider?.value ?? null;
  const member = { dateKind: null, missingFromSource: false, mapValue };
  if (groupValue != null) return { ...member, value: groupValue, kind: "group", date: groupDate };
  if (shared) return { ...member, value: shared.value, kind: "shared", date: shared.enteredAt };
  if (provider) return { ...provider, mapValue };
  return { ...member, value: null, kind: "none", date: null };
}

export function resolvePracticalInfo(input: PracticalInfoResolutionInput): ResolvedPracticalInfo {
  const provider = input.provider;

  let providerWebsite: Candidate<string> | null = null;
  if (provider?.website) {
    providerWebsite = {
      value: provider.website,
      kind: "provider",
      date: provider.websiteVerifiedAt ?? provider.fetchedAt,
      dateKind: "fetched",
      missingFromSource: Boolean(provider.websiteMissingSince),
    };
  } else if (input.placeWebsite) {
    providerWebsite = {
      value: input.placeWebsite,
      kind: input.hasExternalSource ? "provider" : "place",
      date: null,
      dateKind: null,
      missingFromSource: false,
    };
  }

  const providerHours: Candidate<OpeningHoursSchedule> | null = provider?.openingHours
    ? {
        value: provider.openingHours,
        kind: "provider",
        // Ett datum som källan själv anger väger tyngst; därefter när
        // Matrundan senast såg värdet i källan. Aldrig hämtningstiden för ett
        // värde som källan har tappat.
        date:
          provider.openingHoursCheckDate ??
          provider.openingHoursVerifiedAt ??
          (provider.openingHoursMissingSince ? null : provider.fetchedAt),
        dateKind: provider.openingHoursCheckDate ? "confirmed" : "fetched",
        missingFromSource: Boolean(provider.openingHoursMissingSince),
      }
    : null;

  return {
    website: resolveField(
      input.group.website,
      input.group.websiteUpdatedAt,
      input.shared.website,
      providerWebsite,
    ),
    openingHours: resolveField(
      input.group.openingHours,
      input.group.openingHoursUpdatedAt,
      input.shared.openingHours,
      providerHours,
    ),
  };
}

const MONTH_YEAR = new Intl.DateTimeFormat("sv-SE", { month: "short", year: "numeric" });

export function formatSourceMonth(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return null;
  return MONTH_YEAR.format(date).replace(".", "");
}

/** Kort, ärlig källmärkning. Visar aldrig grupp, medlem eller källgrupp. */
export function practicalSourceLabel(field: ResolvedPracticalField<unknown>): string | null {
  const month = formatSourceMonth(field.date);
  switch (field.kind) {
    case "group":
      return "Gruppens uppgift";
    case "shared":
      return month ? `Angivet i Matrundan · ${month}` : "Angivet i Matrundan";
    case "provider":
      if (field.missingFromSource) {
        return month
          ? `Enligt OpenStreetMap · senast bekräftad ${month}`
          : "Enligt OpenStreetMap · inte längre bekräftad";
      }
      // Utan kontrolldatum kommer värdet från stället självt (kartdata som
      // sparades när det lades till) och ursprunget är inte säkert OSM.
      if (!month) return "Från kartdata";
      return field.dateKind === "confirmed"
        ? `Enligt OpenStreetMap · bekräftad ${month}`
        : `Enligt OpenStreetMap · hämtad ${month}`;
    default:
      return null;
  }
}

export function sameOpeningHours(
  left: OpeningHoursSchedule | null,
  right: OpeningHoursSchedule | null,
): boolean {
  return JSON.stringify(left?.days ?? null) === JSON.stringify(right?.days ?? null);
}
