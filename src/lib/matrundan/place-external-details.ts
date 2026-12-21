import type { OpeningHoursSchedule } from "./opening-hours";
import type { ExternalPlaceLocation } from "./place-location-sync";

/**
 * Leverantörens uppgifter för ett verifierat ställe, så som klienten ser dem.
 * Fältvisa datum gör att gränssnittet kan visa ärlig proveniens: när ett värde
 * senast bekräftades och om källan sedan dess har tappat det.
 */
export interface PlaceExternalDetails {
  openingHours: OpeningHoursSchedule | null;
  website: string | null;
  timezone: string | null;
  location: ExternalPlaceLocation | null;
  fetchedAt: string;
  attribution: string;
  websiteVerifiedAt?: string | null;
  openingHoursVerifiedAt?: string | null;
  websiteMissingSince?: string | null;
  openingHoursMissingSince?: string | null;
  openingHoursCheckDate?: string | null;
}

export const PLACE_DATA_ATTRIBUTION = "Platsdata från Geoapify och © OpenStreetMap-bidragsgivare.";
