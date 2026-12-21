import type { OpeningHoursSchedule } from "./opening-hours";

/**
 * En enda regel för vilken webbplats och vilka öppettider en grupp ser, och
 * varifrån de kommer. Används av live, demo och exempelgruppen. Servern har
 * redan filtrerat bort utgångna och ersatta uppgifter samt allt som kan avslöja
 * en annan grupp; modulen avgör bara företräde och presentation.
 *
 * Ordning per fält:
 *   1. gruppens eget val
 *   2. gemensam uppgift som platsunderhållet bekräftat
 *   3. leverantören (även ett värde som källan sedan tappat, med sitt datum)
 *   4. giltig gemensam uppgift från en medlem
 *   5. inget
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
  /** Det värde gruppen skulle se utan sitt eget val. */
  fallback: T | null;
  fallbackKind: PracticalInfoSourceKind;
}

export interface SharedFactInput<T> {
  value: T;
  enteredAt: string;
  expiresAt?: string | null;
  confirmed: boolean;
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
  now?: Date;
}

export interface ResolvedPracticalInfo {
  website: ResolvedPracticalField<string>;
  openingHours: ResolvedPracticalField<OpeningHoursSchedule>;
}

/** Gruppens egna öppettider äldre än så får en lugn fråga om de stämmer. */
export const GROUP_OPENING_HOURS_STALE_MS = 183 * 24 * 60 * 60 * 1000;

function sharedIsValid<T>(fact: SharedFactInput<T> | null, now: Date): fact is SharedFactInput<T> {
  if (!fact) return false;
  if (!fact.expiresAt) return true;
  const expires = new Date(fact.expiresAt).getTime();
  return Number.isFinite(expires) && expires > now.getTime();
}

interface Candidate<T> {
  value: T;
  kind: PracticalInfoSourceKind;
  date: string | null;
  dateKind: "confirmed" | "fetched" | null;
  missingFromSource: boolean;
}

function baseCandidate<T>(
  shared: SharedFactInput<T> | null,
  provider: Candidate<T> | null,
  now: Date,
): Candidate<T> | null {
  const validShared = sharedIsValid(shared, now) ? shared : null;
  if (validShared?.confirmed) {
    return {
      value: validShared.value,
      kind: "shared",
      date: validShared.enteredAt,
      dateKind: null,
      missingFromSource: false,
    };
  }
  if (provider) return provider;
  if (validShared) {
    return {
      value: validShared.value,
      kind: "shared",
      date: validShared.enteredAt,
      dateKind: null,
      missingFromSource: false,
    };
  }
  return null;
}

function resolveField<T>(
  groupValue: T | null,
  groupDate: string | null,
  base: Candidate<T> | null,
): ResolvedPracticalField<T> {
  const fallback = base?.value ?? null;
  const fallbackKind = base?.kind ?? "none";
  if (groupValue != null) {
    return {
      value: groupValue,
      kind: "group",
      date: groupDate,
      dateKind: null,
      missingFromSource: false,
      fallback,
      fallbackKind,
    };
  }
  if (base) return { ...base, fallback, fallbackKind };
  return {
    value: null,
    kind: "none",
    date: null,
    dateKind: null,
    missingFromSource: false,
    fallback: null,
    fallbackKind: "none",
  };
}

export function resolvePracticalInfo(input: PracticalInfoResolutionInput): ResolvedPracticalInfo {
  const now = input.now ?? new Date();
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
      baseCandidate(input.shared.website, providerWebsite, now),
    ),
    openingHours: resolveField(
      input.group.openingHours,
      input.group.openingHoursUpdatedAt,
      baseCandidate(input.shared.openingHours, providerHours, now),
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

export function groupOpeningHoursLookStale(
  field: ResolvedPracticalField<OpeningHoursSchedule>,
  now = new Date(),
): boolean {
  if (field.kind !== "group" || !field.date) return false;
  const changed = new Date(field.date).getTime();
  return Number.isFinite(changed) && now.getTime() - changed > GROUP_OPENING_HOURS_STALE_MS;
}

export function sameOpeningHours(
  left: OpeningHoursSchedule | null,
  right: OpeningHoursSchedule | null,
): boolean {
  return JSON.stringify(left?.days ?? null) === JSON.stringify(right?.days ?? null);
}
