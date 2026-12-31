import type { MultiPolygon, Polygon } from "geojson";

export type PlaceCategory = "restaurang" | "café" | "bageri" | "snabbmat" | "pub" | "matvagn";

export type Occasion = "snabbt" | "avslappnat" | "middag";
export type ReviewModel =
  "food_v0_overall" | "food_v0_3d" | "food_v1_takeaway" | "food_v1_quick" | "food_v1_atmosphere";

export type Role = "ägare" | "admin" | "medlem";
export type GroupLifecycleStatus = "active" | "archived";
export type PlaceCollectionStatus = "active" | "archived";
export type PlaceSourceStatus = "active" | "superseded";
export type SearchRadiusKm = 1 | 2 | 3 | 5 | 10 | 25 | 50;
export type SearchAreaMode = "point" | "boundary";
export type SearchAreaBoundaryGeometry = Polygon | MultiPolygon;
export type OwnVisitParticipationStatus = "participant" | "declined" | "none";
export type VisitMeal = "frukost" | "lunch" | "fika" | "middag" | "dryck" | "kväll";

export interface Member {
  id: string;
  name: string;
  /** Emoji-avatar (default). Rendreras som text i MemberAvatar. */
  avatar?: string;
  /** Valfri bildavatar (t.ex. Google-profilbild). Prioriteras när emoji saknas. */
  avatarImage?: string;
  role: Role;
}

export interface PlaceSource {
  provider: string;
  providerPlaceId: string;
  status: PlaceSourceStatus;
  firstSeenAt?: string;
  lastSeenAt?: string;
  validFrom?: string;
  validTo?: string | null;
}

export interface Place {
  id: string;
  name: string;
  /** Resolverad kategori för den aktiva gruppen. */
  category: PlaceCategory;
  /** Kanonisk kategori innan eventuell gruppspecifik korrigering. */
  canonicalCategory?: PlaceCategory;
  /** Null/undefined betyder att gruppen använder kanonisk kategori. */
  categoryOverride?: PlaceCategory | null;
  /** Resolverade kökstyper för den aktiva gruppen. */
  cuisines: string[];
  /** Kanoniska kökstyper innan eventuell gruppspecifik korrigering. */
  canonicalCuisines?: string[];
  /** Null/undefined betyder att gruppen använder kanonisk kökstyper. */
  cuisinesOverride?: string[] | null;
  /** Gruppens uttryckliga symbolval. Null/undefined betyder automatisk symbol. */
  symbolOverride?: string | null;
  occasions: Occasion[];
  address: string;
  city: string;
  area?: string;
  lat?: number;
  lng?: number;
  /** Resolverad webbplats för den aktiva gruppen. */
  website?: string;
  /** Webbplats på det kanoniska matstället. */
  canonicalWebsite?: string;
  /** Null/undefined betyder att gruppen använder den kanoniska webbplatsen. */
  websiteOverride?: string | null;
  /** Externa källkopplingar utan rå leverantörsdata. */
  sources?: PlaceSource[];
  addedBy: string;
  addedAt: string;
  notes?: string;
  photo?: string;
  collectionStatus?: PlaceCollectionStatus;
  archivedAt?: string | null;
  archivedBy?: string | null;
  /** Gruppen ser stället som stängt för gott. Besök, betyg och bilder är kvar. */
  permanentlyClosed?: boolean;
  /**
   * Ursprung för gruppens koppling till stället (`group_places.origin`):
   * - `manual`: skapat i denna grupp
   * - `provider`: importerat från extern källa (t.ex. Geoapify) i denna grupp
   * - `shared`: kopplat in via delning från en annan grupp
   * Används bl.a. för Fullträff-badgen som inte utlöses av delade platser.
   */
  origin?: "manual" | "provider" | "shared";
}

export interface VisibleReview {
  id: string;
  userId: string;
  /** Null för scorelösa besök, i dag `Något att dricka`. */
  overall: number | null;
  taste?: number | null;
  value?: number | null;
  service?: number | null;
  atmosphere?: number | null;
  /** Explicit, historiskt låst modell för hur just den här reviewn räknas. */
  reviewModel?: ReviewModel | null;
  comment?: string | null;
  ratingVisible: boolean;
  commentVisible: boolean;
}

export interface VisitParticipant {
  id: string;
  name: string;
  avatar?: string | null;
  avatarImage?: string | null;
  /**
   * active = fortfarande medlem i gruppen;
   * left = tidigare medlem;
   * guest = besökslokal gäst utan gruppmedlemskap eller progression.
   */
  status: "active" | "left" | "guest";
}

export interface VisitPhoto {
  revision?: string | null;
  /** Kortlivad signerad/blob-URL i live-läge eller data-/asset-URL i demo. */
  url?: string;
  /** Finns endast för media i den aktiva gruppens egen Storage-kontext. */
  storagePath?: string;
  /** Opaque serverleveransnyckel för uttryckligt cross-group-delad media. */
  deliveryToken?: string;
  uploadedBy: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  /** Stabil sorteringspunkt för galleriet. Legacydata kan sakna värdet. */
  createdAt?: string;
  updatedAt: string;
}

export interface Visit {
  id: string;
  placeId: string;
  date: string;
  /** `kväll` finns kvar enbart för historisk data; nya besök använder inte värdet. */
  meal: VisitMeal;
  /** På plats är normalfallet. Undefined i äldre klientdata behandlas som false. */
  isTakeaway?: boolean;
  /** Endast faktiska gruppmedlemmar. Gäster ligger i participants med status guest. */
  participantIds: string[];
  /** Den inloggade användarens kanoniska deltagarstatus på just detta besök. */
  currentUserParticipationStatus?: OwnVisitParticipationStatus;
  /** Aggregerad score. 0 betyder att besöket saknar score och ingår inte i betygssnitt. */
  overall: number;
  taste?: number;
  value?: number;
  service?: number;
  atmosphere?: number;
  comment?: string;
  /**
   * Deltagaren som skrev `comment`, härledd från samma synliga omdöme.
   * Saknas när kommentaren saknas eller när upphovet inte är känt.
   */
  commentAuthorId?: string;
  createdBy: string;
  /** Privata deltagarbilder som är uttryckligt synliga i den aktiva gruppen. */
  photos?: VisitPhoto[];
  /**
   * Bakåtkompatibel representativ bild. Nya ytor ska använda photos när de
   * behöver hela besöksminnet.
   */
  photo?: VisitPhoto | null;
  /** original = besöket registrerades i denna grupp; shared = tillagt från annan grupp. */
  linkType?: "original" | "shared";
  linkedBy?: string;
  linkedAt?: string;
  /** Antal deltagare vars identitet inte får visas i denna grupp. */
  externalParticipantCount?: number;
  /** Räknas mot progression i denna grupp (alltid true för original). */
  countsForProgression?: boolean;
  /** Recensioner/kommentarer som är synliga för denna grupp – bas för aggregat och UI. */
  visibleReviews?: VisibleReview[];
  /** Grupprelevanta medlemmar samt privata gäster i besökets ursprungsgrupp. */
  participants?: VisitParticipant[];
}

export interface Favorite {
  memberId: string;
  placeId: string;
}

/**
 * Legacy-modellen för ett enda förvalt sökområde. Behålls tillfälligt för
 * kompatibilitet med äldre grupper och klienter.
 */
export interface HomeLocation {
  label: string;
  verified: boolean;
  lat?: number;
  lng?: number;
  provider?: "geoapify";
  placeId?: string;
}

/**
 * Ett verifierat sökområde. Äldre klientobjekt utan searchMode behandlas som
 * point så att punkt + radie-semantiken aldrig ändras tyst.
 */
export interface SearchArea {
  /** Tillfälligt underlag för serverns kontroll vid första sparandet. */
  lookup?: { text: string; sourceId: string };
  id: string;
  label: string;
  lat: number;
  lng: number;
  provider: "geoapify" | "demo";
  placeId: string;
  searchMode?: SearchAreaMode;
  resultType?: string;
  /** Sessionsdata för kartan; sparas inte i group_search_areas. */
  boundary?: SearchAreaBoundaryGeometry;
}

export interface Group {
  id: string;
  name: string;
  emoji: string;
  /** Legacy: används fortfarande av demo-läget för fallback-stad. */
  city: string;
  createdAt: string;
  ownerId: string;
  lifecycleStatus?: GroupLifecycleStatus;
  archivedAt?: string | null;
  archivedBy?: string | null;
  /** Om delade besök räknas mot progression. */
  sharedVisitsCountForProgression?: boolean;
  /** Legacy-fält för äldre grupper. Nya flöden använder searchAreas. */
  homeLocation?: HomeLocation | null;
  /** Gruppens vanliga sökområden. Alla är valda när sökningen öppnas. */
  searchAreas?: SearchArea[];
  /** Standardavstånd för punktbaserade sökområden. */
  defaultSearchRadiusKm?: SearchRadiusKm;
}

export type NextStopDateResponseValue = "fits" | "not_fits" | "unsure";
export type NextStopDateProposalStatus = "active" | "confirmed" | "cancelled";

export interface NextStopDateResponse {
  memberId: string;
  response: NextStopDateResponseValue;
  updatedAt: string;
}

/** Legacy singeldatum-modell för äldre klienter under v2-övergången. */
export interface NextStopDateProposal {
  id: string;
  placeId: string;
  /** Lokal kalenderdag i formatet YYYY-MM-DD. */
  date: string;
  /** Valfri lokal tid i formatet HH:mm. */
  time?: string | null;
  createdBy: string;
  status: NextStopDateProposalStatus;
  createdAt: string;
  updatedAt: string;
  confirmedAt?: string | null;
  confirmedBy?: string | null;
  cancelledAt?: string | null;
  cancelledBy?: string | null;
  responses: NextStopDateResponse[];
}

export interface NextStopPlaceSupport {
  memberId: string;
  updatedAt: string;
}

export interface NextStopPlaceProposal {
  id: string;
  placeId: string;
  /** Null när kontot har raderats; förslaget kan ändå ligga kvar som gruppens idé. */
  proposedBy?: string | null;
  comment?: string | null;
  createdAt: string;
  supports: NextStopPlaceSupport[];
}

/**
 * Nästa ställe v2: flera bevarade ställesförslag + en gemensam dag utan klockslag.
 * selectedPlaceId är gruppens aktuella fokuserade nästa ställe och speglar
 * group_next_place för bakåtkompatibilitet. plannedTime finns endast som
 * övergångsfält och ska vara null i v2.
 */
export interface NextStopState {
  revision: number;
  plannedDate?: string | null;
  plannedTime?: string | null;
  selectedPlaceId?: string | null;
  proposals: NextStopPlaceProposal[];
}

export type ActivityKind =
  "added" | "visited" | "favorited" | "next-picked" | "member-joined" | "place-merged";

export type ActivityTarget =
  | { kind: "place"; placeId: string }
  | { kind: "visit"; placeId: string; visitId: string }
  | { kind: "member"; memberId: string };

export interface Activity {
  id: string;
  kind: ActivityKind;
  memberId: string;
  placeId?: string;
  visitId?: string;
  at: string;
  text: string;
  target?: ActivityTarget;
}

export interface AppState {
  version: string;
  currentUserId: string;
  group: Group;
  members: Member[];
  places: Place[];
  visits: Visit[];
  favorites: Favorite[];
  activity: Activity[];
  /** Legacy/bakåtkompatibel projektion av gruppens aktuella fokuserade nästa ställe. */
  nextPlaceId: string | null;
  /** Ett öppet eller bekräftat legacy-datumförslag för äldre klienter. */
  nextStopDateProposal?: NextStopDateProposal | null;
  /** Ny gruppscopad nästa-stopp-modell. Undefined betyder att aktuella read-modellen ännu saknas. */
  nextStop?: NextStopState | null;
}

export const CATEGORY_LABEL: Record<PlaceCategory, string> = {
  restaurang: "Restaurang",
  café: "Café",
  bageri: "Bageri",
  snabbmat: "Snabbmat",
  pub: "Pub",
  matvagn: "Matvagn",
};

export const OCCASION_LABEL: Record<Occasion, string> = {
  snabbt: "Snabbt & enkelt",
  avslappnat: "Avslappnat",
  middag: "Något extra",
};

export const OCCASION_DESCRIPTION: Record<Occasion, string> = {
  snabbt: "När ni vill äta enkelt och smidigt, utan att besöket behöver stå i centrum.",
  avslappnat:
    "När ni vill slå er ner och umgås en stund, utan att det behöver vara något speciellt.",
  middag:
    "När ni vill att det ska kännas lite mer speciellt – genom maten, miljön, servicen eller stämningen.",
};

/** Varför typen spelar roll för betyget. En enda källa för all hjälptext (Issue #577). */
export const OCCASION_CONTRAST_EXAMPLE =
  "Ett enkelt gatukök och en finkrog är olika slags matupplevelser. Båda kan få lika höga betyg – fast av olika skäl.";

export const OCCASION_VALUES = [
  "snabbt",
  "avslappnat",
  "middag",
] as const satisfies readonly Occasion[];

export function resolveActivityTarget(a: Activity): ActivityTarget | null {
  if (a.target) return a.target;
  if (a.kind === "visited" && a.placeId && a.visitId) {
    return { kind: "visit", placeId: a.placeId, visitId: a.visitId };
  }
  if (
    (a.kind === "added" ||
      a.kind === "favorited" ||
      a.kind === "next-picked" ||
      a.kind === "place-merged") &&
    a.placeId
  ) {
    return { kind: "place", placeId: a.placeId };
  }
  if (a.kind === "member-joined" && a.memberId) {
    return { kind: "member", memberId: a.memberId };
  }
  return null;
}
