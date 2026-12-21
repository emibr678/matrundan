import type {
  PlaceMaintenanceField,
  PlaceMaintenanceIssueCategory,
  PlaceMaintenanceWorkItem,
} from "./place-maintenance";

/**
 * Platsunderhållets arbetslista: ett ställe per rad, och inom stället ett
 * ärende per sak att göra. Rapporter om samma ställe och fält från flera
 * grupper slås ihop till ett ärende, så att samma arbete aldrig görs två gånger.
 */

export type MaintenancePrimaryAction =
  "open_osm" | "decide_source_conflict" | "decide_shared_conflict" | "link_source";

export interface MaintenanceIssue {
  key: string;
  issueCategory: PlaceMaintenanceIssueCategory;
  field: PlaceMaintenanceField | null;
  /** Alla underliggande rader; en handling gäller dem alla. */
  items: PlaceMaintenanceWorkItem[];
  waitingForOsm: boolean;
  /** Servern avslutar ärendet själv när källan visar ändringen. */
  autoCloses: boolean;
  sentence: string;
  primaryAction: MaintenancePrimaryAction;
  /** Antal rapporter som slagits ihop (1 för systemärenden). */
  reportCount: number;
  descriptions: string[];
}

export interface MaintenancePlaceGroup {
  key: string;
  name: string;
  /** Den första raden, för plats- och källuppgifter. */
  lead: PlaceMaintenanceWorkItem;
  issues: MaintenanceIssue[];
  waitingForOsm: boolean;
  priority: number;
}

/** Ärendetyper som servern stänger när källan visar ändringen (inte rapporter). */
const AUTO_CLOSING = new Set<PlaceMaintenanceIssueCategory>([
  "missing_in_source",
  "source_conflict",
  "source_value_removed",
  "source_unavailable",
  "missing_in_osm",
]);

const FIELD_NAME: Record<PlaceMaintenanceField, string> = {
  website: "webbplats",
  opening_hours: "öppettider",
};

const REPORT_FIELD: Partial<Record<PlaceMaintenanceIssueCategory, PlaceMaintenanceField>> = {
  wrong_website: "website",
  wrong_opening_hours: "opening_hours",
};

export function issueSentence(
  category: PlaceMaintenanceIssueCategory,
  field: PlaceMaintenanceField | null,
  reportCount: number,
): string {
  const fieldName = field ? FIELD_NAME[field] : "uppgiften";
  const reports = reportCount > 1 ? `${reportCount} rapporter: ` : "Rapport: ";
  switch (category) {
    case "missing_in_source":
      return `Matrundan har ${fieldName} som OpenStreetMap saknar.`;
    case "source_conflict":
      return `Matrundans ${fieldName} skiljer sig från OpenStreetMap.`;
    case "shared_fact_conflict":
      return `En ny uppgift om ${fieldName} skiljer sig från den som gäller nu.`;
    case "source_value_removed":
      return `OpenStreetMap har inte längre ${fieldName}. Matrundan visar det tidigare värdet med sitt datum.`;
    case "source_unavailable":
      return "Kartkällan hittar inte längre stället. Det kan ha stängt eller bytt identitet.";
    case "unmatched_verified_manual":
      return "Manuellt tillagt ställe utan kartkälla.";
    case "missing_in_osm":
      return `${reports}stället saknas i OpenStreetMap.`;
    case "closed_or_replaced":
      return `${reports}stället kan ha stängt eller ersatts.`;
    case "wrong_name":
      return `${reports}namnet stämmer inte.`;
    case "wrong_address":
      return `${reports}adressen eller kartpositionen stämmer inte.`;
    case "wrong_website":
      return `${reports}webbplatsen stämmer inte.`;
    case "wrong_opening_hours":
      return `${reports}öppettiderna stämmer inte.`;
    case "duplicate":
      return `${reports}stället kan vara en dubblett.`;
    default:
      return `${reports}något i platsdatan stämmer inte.`;
  }
}

export function primaryActionFor(
  category: PlaceMaintenanceIssueCategory,
): MaintenancePrimaryAction {
  if (category === "source_conflict") return "decide_source_conflict";
  if (category === "shared_fact_conflict") return "decide_shared_conflict";
  if (category === "unmatched_verified_manual") return "link_source";
  return "open_osm";
}

function issuePriority(issue: MaintenanceIssue): number {
  if (issue.waitingForOsm) return 9;
  const first = issue.items[0];
  if (first.kind === "reported_error") return 1;
  switch (issue.issueCategory) {
    case "source_conflict":
    case "shared_fact_conflict":
      return 2;
    case "source_unavailable":
    case "source_value_removed":
      return 3;
    case "unmatched_verified_manual":
      return 4;
    default:
      return 5;
  }
}

function placeKey(item: PlaceMaintenanceWorkItem): string {
  if (item.placeId) return `place:${item.placeId}`;
  if (item.externalReference) {
    return `ref:${item.externalReference.provider}:${item.externalReference.providerPlaceId}`;
  }
  return `item:${item.workItemId}`;
}

function issueKey(item: PlaceMaintenanceWorkItem): string {
  // Rapporter om samma fält slås ihop med varandra, men aldrig med ett
  // systemärende: de kräver olika beslut.
  const field = item.field ?? REPORT_FIELD[item.issueCategory] ?? null;
  const waiting = item.status === "needs_osm" ? "osm" : "todo";
  if (item.kind === "reported_error") {
    return `report:${field ?? item.issueCategory}:${waiting}`;
  }
  return `system:${item.issueCategory}:${field ?? ""}:${item.workItemId}`;
}

export function groupMaintenanceItems(items: PlaceMaintenanceWorkItem[]): MaintenancePlaceGroup[] {
  const places = new Map<string, Map<string, PlaceMaintenanceWorkItem[]>>();
  for (const item of items) {
    const pKey = placeKey(item);
    const issues = places.get(pKey) ?? new Map<string, PlaceMaintenanceWorkItem[]>();
    const iKey = issueKey(item);
    issues.set(iKey, [...(issues.get(iKey) ?? []), item]);
    places.set(pKey, issues);
  }

  const groups: MaintenancePlaceGroup[] = [];
  for (const [key, issueMap] of places) {
    const issues: MaintenanceIssue[] = [];
    for (const [iKey, grouped] of issueMap) {
      const first = grouped[0];
      const field = first.field ?? REPORT_FIELD[first.issueCategory] ?? null;
      const reportCount = first.kind === "reported_error" ? grouped.length : 1;
      const issue: MaintenanceIssue = {
        key: `${key}|${iKey}`,
        issueCategory: first.issueCategory,
        field,
        items: grouped,
        waitingForOsm: grouped.every((item) => item.status === "needs_osm"),
        autoCloses: first.kind === "improvement_candidate" && AUTO_CLOSING.has(first.issueCategory),
        sentence: issueSentence(first.issueCategory, field, reportCount),
        primaryAction: primaryActionFor(first.issueCategory),
        reportCount,
        descriptions: grouped
          .map((item) => item.reportDescription?.trim())
          .filter((value): value is string => Boolean(value)),
      };
      issues.push(issue);
    }
    issues.sort((left, right) => issuePriority(left) - issuePriority(right));
    const lead = issues[0].items[0];
    groups.push({
      key,
      name: lead.name,
      lead,
      issues,
      waitingForOsm: issues.every((issue) => issue.waitingForOsm),
      priority: Math.min(...issues.map(issuePriority)),
    });
  }

  return groups.sort(
    (left, right) =>
      left.priority - right.priority ||
      left.lead.createdAt.localeCompare(right.lead.createdAt) ||
      left.name.localeCompare(right.name, "sv-SE"),
  );
}

/** Nästa ställe att visa efter en handling: samma position i listan, annars föregående. */
export function nextGroupKey(
  before: MaintenancePlaceGroup[],
  after: MaintenancePlaceGroup[],
  handledKey: string,
): string | null {
  if (after.some((group) => group.key === handledKey)) return handledKey;
  const index = before.findIndex((group) => group.key === handledKey);
  const candidate = after[Math.max(0, Math.min(index, after.length - 1))];
  return candidate?.key ?? null;
}

/** Länk för att rätta stället i OpenStreetMap; exakt objekt när källan är känd. */
export function osmEditUrl(item: PlaceMaintenanceWorkItem): string | null {
  const source = item.activeSource;
  if (source?.provider === "openstreetmap") {
    const match = /^(node|way|relation):(\d+)$/.exec(source.providerPlaceId);
    if (match) return `https://www.openstreetmap.org/${match[1]}/${match[2]}`;
  }
  if (item.lat == null || item.lng == null) return null;
  const lat = item.lat.toFixed(6);
  const lng = item.lng.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=19/${lat}/${lng}`;
}
