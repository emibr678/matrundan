import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock3,
  ExternalLink,
  Globe2,
  Loader2,
  MapPin,
  Search,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";

import { OpeningHoursScheduleList } from "@/components/matrundan/PlacePracticalInfo";
import { groupedOpeningHoursDeviations } from "@/lib/matrundan/opening-hours-diff";
import { PlaceMap } from "@/components/matrundan/PlaceMap";
import { ConfirmActionDialog } from "@/components/matrundan/ConfirmActionDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { appPageTitle } from "@/lib/app-environment";
import { isOpeningHoursSchedule, type OpeningHoursSchedule } from "@/lib/matrundan/opening-hours";
import {
  decidePlaceFactConflict,
  dismissPlaceMaintenanceWorkItem,
  getPlaceMaintenanceAccess,
  getPlaceReverificationSummary,
  listPlaceMaintenanceWorkItemsV2,
  markPlaceMaintenanceWorkItemNeedsOsm,
  PLACE_MAINTENANCE_DISMISSAL_LABEL,
  resolvePlaceMaintenanceWorkItem,
  type PlaceFactConflictDecision,
  type PlaceMaintenanceDismissalReason,
  type PlaceMaintenanceFactValue,
  type PlaceMaintenanceWorkItem,
  type PlaceReverificationSummary,
} from "@/lib/matrundan/place-maintenance";
import {
  DEMO_HISTORY_ITEMS,
  DEMO_MATCHES,
  DEMO_REVERIFICATION_SUMMARY,
  DEMO_TODO_ITEMS,
} from "@/lib/matrundan/place-maintenance-demo";
import {
  groupMaintenanceItems,
  issueSentence,
  nextGroupKey,
  osmEditUrl,
  type MaintenanceIssue,
  type MaintenancePlaceGroup,
} from "@/lib/matrundan/place-maintenance-groups";
import {
  linkPlaceMaintenanceProviderMatch,
  searchPlaceMaintenanceProviderMatches,
  type PlaceMaintenanceProviderMatch,
} from "@/lib/matrundan/place-maintenance.functions";
import { formatSourceMonth } from "@/lib/matrundan/practical-info-resolution";
import { useSession } from "@/lib/matrundan/session";
import { CATEGORY_LABEL } from "@/lib/matrundan/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/platsunderhall")({
  head: () => ({
    meta: [
      { title: appPageTitle("Platsunderhåll") },
      {
        name: "description",
        content: "Intern global arbetsyta för granskning och underhåll av Matrundans platsdata.",
      },
    ],
  }),
  component: PlaceMaintenancePage,
});

type Scope = "todo" | "history";
type AccessState = "loading" | "allowed" | "denied";

function formatDate(value: string | null) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "short" }).format(parsed);
}

function itemLocation(item: PlaceMaintenanceWorkItem) {
  return [item.address, item.area, item.city].filter(Boolean).join(" · ");
}

function asSchedule(value: unknown): OpeningHoursSchedule | null {
  return isOpeningHoursSchedule(value) ? value : null;
}

function FactValue({
  field,
  value,
}: {
  field: MaintenanceIssue["field"];
  value: PlaceMaintenanceFactValue | undefined | null;
}) {
  if (field === "opening_hours") {
    const schedule = asSchedule(value?.openingHours);
    return schedule ? (
      <OpeningHoursScheduleList schedule={schedule} timezone="Europe/Stockholm" />
    ) : (
      <span className="text-muted-foreground">Ingen uppgift</span>
    );
  }
  const website = value?.website ?? null;
  return website ? (
    <a
      href={website}
      target="_blank"
      rel="noreferrer"
      className="inline-flex max-w-full items-center gap-1 break-all text-primary hover:underline"
    >
      {website}
      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
    </a>
  ) : (
    <span className="text-muted-foreground">Ingen uppgift</span>
  );
}

function FactColumn({
  title,
  meta,
  field,
  value,
}: {
  title: string;
  meta?: string | null;
  field: MaintenanceIssue["field"];
  value: PlaceMaintenanceFactValue | undefined | null;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-border/70 bg-background/50 p-3">
      <div className="text-xs font-medium">{title}</div>
      {meta ? <div className="text-[11px] text-muted-foreground">{meta}</div> : null}
      <div className="mt-2 text-sm">
        <FactValue field={field} value={value} />
      </div>
    </div>
  );
}

function sourceLink(value: PlaceMaintenanceFactValue | undefined) {
  if (!value?.publicSourceUrl) return null;
  return (
    <a
      href={value.publicSourceUrl}
      target="_blank"
      rel="noreferrer"
      className="inline-flex max-w-full items-center gap-1 break-all text-xs text-primary hover:underline"
    >
      Källa: {value.publicSourceUrl}
      <ExternalLink className="h-3 w-3 shrink-0" />
    </a>
  );
}

/** Långa scheman: de avvikande dagarna visas först. */
function ScheduleDeviations({
  field,
  left,
  right,
  leftLabel,
  rightLabel,
}: {
  field: MaintenanceIssue["field"];
  left: PlaceMaintenanceFactValue | undefined;
  right: PlaceMaintenanceFactValue | undefined;
  leftLabel: string;
  rightLabel: string;
}) {
  if (field !== "opening_hours") return null;
  const a = asSchedule(left?.openingHours);
  const b = asSchedule(right?.openingHours);
  if (!a || !b) return null;
  const days = groupedOpeningHoursDeviations(a, b);
  if (days.length === 0) return null;
  return (
    <div className="rounded-xl bg-muted/40 p-3">
      <div className="text-xs font-medium">Skiljer sig</div>
      <dl className="mt-1 space-y-1.5 text-sm">
        {days.map((day) => (
          <div key={day.key} className="grid gap-0.5">
            <dt className="font-medium">{day.label}</dt>
            <dd className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {leftLabel}: {day.left} · {rightLabel}: {day.right}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Hela veckan ligger bakom en knapp när avvikande dagar redan visas. */
function hasScheduleDeviations(
  field: MaintenanceIssue["field"],
  left: PlaceMaintenanceFactValue | undefined,
  right: PlaceMaintenanceFactValue | undefined,
) {
  if (field !== "opening_hours") return false;
  const a = asSchedule(left?.openingHours);
  const b = asSchedule(right?.openingHours);
  return Boolean(a && b && groupedOpeningHoursDeviations(a, b).length > 0);
}

function FullWeek({ collapsed, children }: { collapsed: boolean; children: React.ReactNode }) {
  if (!collapsed) return <>{children}</>;
  return (
    <details className="group rounded-xl border border-border/70 bg-background/50">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
        Visa hela veckan
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}

/**
 * Den offentliga webbadress som gäller nu: gemensam uppgift eller kartdata.
 * Gruppers egna länkar och rapporttext ingår aldrig i ärendet.
 */
function currentPublicWebsite(item: PlaceMaintenanceWorkItem) {
  const facts = item.currentFacts?.website;
  const shared = typeof facts?.shared?.value === "string" ? facts.shared.value : null;
  if (shared) return { url: shared, label: "Gemensam uppgift i Matrundan" };
  const source = typeof facts?.source?.value === "string" ? facts.source.value : null;
  if (source) return { url: source, label: "Från kartdata" };
  return item.website ? { url: item.website, label: "I Matrundan" } : null;
}

function CurrentWebsite({ item }: { item: PlaceMaintenanceWorkItem }) {
  const current = currentPublicWebsite(item);
  return (
    <FactColumn
      title="Webbplats nu"
      meta={current?.label ?? null}
      field="website"
      value={current ? { website: current.url } : null}
    />
  );
}

function IssueComparison({ issue }: { issue: MaintenanceIssue }) {
  const details = issue.items[0].details;
  const entered = (value?: PlaceMaintenanceFactValue) =>
    value?.enteredAt ? `Angivet ${formatSourceMonth(value.enteredAt)}` : null;
  const verified = (value?: PlaceMaintenanceFactValue) =>
    value?.verifiedAt ? `Kontrollerad ${formatSourceMonth(value.verifiedAt)}` : null;

  switch (issue.issueCategory) {
    case "missing_in_source":
      return (
        <div className="space-y-2">
          <FactColumn
            title="I Matrundan"
            meta={entered(details?.matrundan)}
            field={issue.field}
            value={details?.matrundan}
          />
          {sourceLink(details?.matrundan)}
        </div>
      );
    case "source_conflict":
      return (
        <div className="space-y-2">
          <ScheduleDeviations
            field={issue.field}
            left={details?.matrundan}
            right={details?.source}
            leftLabel="Matrundan"
            rightLabel="OpenStreetMap"
          />
          <FullWeek
            collapsed={hasScheduleDeviations(issue.field, details?.matrundan, details?.source)}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <FactColumn
                title="Matrundan"
                meta={entered(details?.matrundan)}
                field={issue.field}
                value={details?.matrundan}
              />
              <FactColumn
                title="OpenStreetMap"
                meta={verified(details?.source)}
                field={issue.field}
                value={details?.source}
              />
            </div>
          </FullWeek>
          {sourceLink(details?.matrundan)}
        </div>
      );
    case "shared_fact_conflict":
      return (
        <div className="space-y-2">
          <ScheduleDeviations
            field={issue.field}
            left={details?.current}
            right={details?.proposed}
            leftLabel="Nu"
            rightLabel="Ny"
          />
          <FullWeek
            collapsed={hasScheduleDeviations(issue.field, details?.current, details?.proposed)}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <FactColumn
                title="Gäller nu"
                meta={entered(details?.current)}
                field={issue.field}
                value={details?.current}
              />
              <FactColumn
                title="Ny uppgift"
                meta={entered(details?.proposed)}
                field={issue.field}
                value={details?.proposed}
              />
            </div>
          </FullWeek>
          {sourceLink(details?.proposed)}
        </div>
      );
    case "source_value_removed":
      return (
        <FactColumn
          title="Senast i OpenStreetMap"
          meta={verified(details?.source)}
          field={issue.field}
          value={details?.source}
        />
      );
    case "wrong_website":
      return <CurrentWebsite item={issue.items[0]} />;
    default:
      break;
  }
  if (issue.descriptions.length === 0) return null;
  return (
    <ul className="space-y-2">
      {issue.descriptions.map((description, index) => (
        <li
          key={index}
          className="rounded-xl border-l-2 border-primary/40 bg-muted/30 px-3 py-2 text-sm leading-relaxed [overflow-wrap:anywhere]"
        >
          {description}
        </li>
      ))}
    </ul>
  );
}

function DismissChoices({
  busy,
  onChoose,
  onCancel,
}: {
  busy: boolean;
  onChoose: (reason: PlaceMaintenanceDismissalReason) => void;
  onCancel: () => void;
}) {
  return (
    <div className="space-y-2 rounded-xl bg-muted/30 p-3">
      <div className="text-xs font-medium">Varför avstår du?</div>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(PLACE_MAINTENANCE_DISMISSAL_LABEL) as PlaceMaintenanceDismissalReason[]).map(
          (reason) => (
            <Button
              key={reason}
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 rounded-full"
              disabled={busy}
              onClick={() => onChoose(reason)}
            >
              {PLACE_MAINTENANCE_DISMISSAL_LABEL[reason]}
            </Button>
          ),
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-11"
          disabled={busy}
          onClick={onCancel}
        >
          Avbryt
        </Button>
      </div>
    </div>
  );
}

function FieldIcon({ field }: { field: MaintenanceIssue["field"] }) {
  if (field === "website") return <Globe2 className="h-4 w-4 shrink-0 text-muted-foreground" />;
  if (field === "opening_hours") {
    return <Clock3 className="h-4 w-4 shrink-0 text-muted-foreground" />;
  }
  return <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />;
}

function PlaceMaintenancePage() {
  const { mode } = useSession();
  const demo = mode === "demo";
  const [access, setAccess] = React.useState<AccessState>(demo ? "allowed" : "loading");
  const [todo, setTodo] = React.useState<PlaceMaintenanceWorkItem[]>(demo ? DEMO_TODO_ITEMS : []);
  const [history, setHistory] = React.useState<PlaceMaintenanceWorkItem[] | null>(
    demo ? DEMO_HISTORY_ITEMS : null,
  );
  const [summary, setSummary] = React.useState<PlaceReverificationSummary>(
    demo ? DEMO_REVERIFICATION_SUMMARY : null,
  );
  const [scope, setScope] = React.useState<Scope>("todo");
  const [selectedKey, setSelectedKey] = React.useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = React.useState(false);
  const [busyIssue, setBusyIssue] = React.useState<string | null>(null);
  const [dismissIssue, setDismissIssue] = React.useState<string | null>(null);
  const [providerMatches, setProviderMatches] = React.useState<PlaceMaintenanceProviderMatch[]>([]);
  const [providerLoading, setProviderLoading] = React.useState(false);
  const [linkTarget, setLinkTarget] = React.useState<{
    issue: MaintenanceIssue;
    match: PlaceMaintenanceProviderMatch;
  } | null>(null);

  const loadTodo = React.useCallback(async () => {
    // Läs hela kön sida för sida så att räknaren och listan alltid stämmer.
    const items: PlaceMaintenanceWorkItem[] = [];
    for (let page = 0; page < 25; page += 1) {
      const result = await listPlaceMaintenanceWorkItemsV2({
        scope: "todo",
        limit: 200,
        offset: items.length,
      });
      items.push(...result.items);
      if (result.items.length === 0 || items.length >= result.total) break;
    }
    setTodo(items);
    return items;
  }, []);

  const loadLive = React.useCallback(async () => {
    try {
      const allowed = await getPlaceMaintenanceAccess();
      if (!allowed) {
        setAccess("denied");
        return;
      }
      await loadTodo();
      setAccess("allowed");
      getPlaceReverificationSummary()
        .then(setSummary)
        .catch(() => setSummary(null));
    } catch {
      setAccess("denied");
    }
  }, [loadTodo]);

  React.useEffect(() => {
    if (demo) return;
    if (mode !== "live") {
      setAccess("denied");
      return;
    }
    void loadLive();
  }, [demo, loadLive, mode]);

  React.useEffect(() => {
    if (scope !== "history" || history || demo || access !== "allowed") return;
    listPlaceMaintenanceWorkItemsV2({ scope: "history", limit: 100 })
      .then((page) => setHistory(page.items))
      .catch(() => {
        setHistory([]);
        toast.error("Historiken kunde inte läsas.");
      });
  }, [access, demo, history, scope]);

  const groups = React.useMemo(() => groupMaintenanceItems(todo), [todo]);
  const selected =
    groups.find((group) => group.key === selectedKey) ??
    (mobileDetailOpen ? null : (groups[0] ?? null));

  const selectedKeyRef = React.useRef<string | null>(null);
  selectedKeyRef.current = selected?.key ?? null;
  // Den senaste kön och användarens val, för åtgärder som svarar sent.
  const todoRef = React.useRef(todo);
  todoRef.current = todo;
  const chosenKeyRef = React.useRef(selectedKey);
  chosenKeyRef.current = selectedKey;
  React.useEffect(() => {
    setProviderMatches([]);
    setDismissIssue(null);
    setProviderLoading(false);
  }, [selected?.key]);

  async function runIssueAction(
    issue: MaintenanceIssue,
    action: (item: PlaceMaintenanceWorkItem) => Promise<void>,
    demoStatus: PlaceMaintenanceWorkItem["status"],
    success: string,
    // En fråga som själv visar utfallet får felet kastat i stället för notiser.
    options: { inDialog?: boolean } = {},
  ) {
    if (!selected) {
      if (options.inDialog) throw new Error("Ärendet kunde inte uppdateras.");
      return;
    }
    const handledKey = selected.key;
    const chosenKey = selectedKey;
    setBusyIssue(issue.key);
    const before = groups;
    // Markerar delärenden som avslutade i vyn.
    const markHandled = (ids: Set<string>) => {
      const now = new Date().toISOString();
      const changed = todoRef.current.map((item) =>
        ids.has(item.workItemId)
          ? { ...item, status: demoStatus, updatedAt: now, resolvedAt: now }
          : item,
      );
      const remaining = changed.filter(
        (item) => item.status === "open" || item.status === "needs_osm",
      );
      todoRef.current = remaining;
      setTodo(remaining);
      return { changed, remaining };
    };
    // Delar som servern har bekräftat. Går kön inte att läsa om efter ett fel
    // stämmer vyn och nästa försök ändå.
    const confirmed = new Set<string>();
    try {
      let nextItems: PlaceMaintenanceWorkItem[];
      if (demo) {
        const ids = new Set(issue.items.map((item) => item.workItemId));
        const { changed, remaining } = markHandled(ids);
        nextItems = remaining;
        setHistory((current) => [
          ...changed.filter((item) => ids.has(item.workItemId) && !remaining.includes(item)),
          ...(current ?? []),
        ]);
      } else {
        // Bara delar som fortfarande är olösta. Ett tidigare försök kan ha
        // hunnit avsluta några av dem.
        const pending = issue.items.filter((item) =>
          todoRef.current.some(
            (open) => open.workItemId === item.workItemId && open.status === item.status,
          ),
        );
        for (const item of pending) {
          await action(item);
          confirmed.add(item.workItemId);
        }
        nextItems = await loadTodo();
        setHistory(null);
      }
      // Ett sent svar ändrar inte vyn om användaren har gått vidare.
      if (chosenKeyRef.current === chosenKey) {
        setDismissIssue(null);
        setProviderMatches([]);
        const after = groupMaintenanceItems(nextItems);
        const next = nextGroupKey(before, after, handledKey);
        setSelectedKey(next);
        if (!next) setMobileDetailOpen(false);
      }
      if (!options.inDialog) toast.success(success);
    } catch (error) {
      if (confirmed.size > 0) markHandled(confirmed);
      if (!options.inDialog) {
        toast.error(error instanceof Error ? error.message : "Ärendet kunde inte uppdateras.");
      }
      // En gruppåtgärd kan ha hunnit avsluta några delärenden innan felet.
      // Läs om kön så att vyn visar det verkliga läget och nästa olösta del.
      // En fråga läser själv om och väntar med nästa försök tills det har gått.
      if (!demo && !options.inDialog) {
        try {
          await loadTodo();
          setHistory(null);
        } catch {
          // Felet ovan räcker som besked. Bekräftade delar är redan borttagna.
        }
      }
      if (options.inDialog) throw error;
    } finally {
      setBusyIssue((current) => (current === issue.key ? null : current));
    }
  }

  const resolveIssue = (issue: MaintenanceIssue) =>
    runIssueAction(
      issue,
      (item) => resolvePlaceMaintenanceWorkItem(item.kind, item.workItemId),
      "resolved",
      "Klart.",
    );

  const waitForOsm = (issue: MaintenanceIssue) =>
    runIssueAction(
      issue,
      (item) => markPlaceMaintenanceWorkItemNeedsOsm(item.kind, item.workItemId),
      "needs_osm",
      "Markerat som väntar på OpenStreetMap.",
    );

  const dismiss = (issue: MaintenanceIssue, reason: PlaceMaintenanceDismissalReason) =>
    runIssueAction(
      issue,
      (item) => dismissPlaceMaintenanceWorkItem(item.kind, item.workItemId, reason),
      "dismissed",
      "Ärendet är avslutat utan åtgärd.",
    );

  const decide = (issue: MaintenanceIssue, decision: PlaceFactConflictDecision) =>
    runIssueAction(
      issue,
      (item) => decidePlaceFactConflict(item.workItemId, decision, item.updatedAt),
      "resolved",
      decision === "use_source" || decision === "keep_current"
        ? "Den befintliga uppgiften gäller."
        : "Matrundans uppgift gäller nu för stället.",
    );

  async function searchMatches(issue: MaintenanceIssue) {
    const item = issue.items[0];
    const placeKey = selected?.key ?? null;
    setProviderLoading(true);
    try {
      const matches = demo
        ? (DEMO_MATCHES[item.workItemId] ?? [])
        : await searchPlaceMaintenanceProviderMatches({
            data: { kind: "improvement_candidate", workItemId: item.workItemId },
          });
      // Ett sent svar för ett ställe som inte längre är valt visas inte.
      if (selectedKeyRef.current !== placeKey) return;
      setProviderMatches(matches);
      if (matches.length === 0) toast.message("Ingen tydlig kartträff hittades nära platsen.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte söka efter kartträffar.");
    } finally {
      setProviderLoading(false);
    }
  }

  async function confirmLink(target: {
    issue: MaintenanceIssue;
    match: PlaceMaintenanceProviderMatch;
  }) {
    const { issue, match } = target;
    await runIssueAction(
      issue,
      async (item) => {
        await linkPlaceMaintenanceProviderMatch({
          data: {
            kind: "improvement_candidate",
            workItemId: item.workItemId,
            providerPlaceId: match.providerPlaceId,
          },
        });
      },
      "resolved",
      "Kartträffen är kopplad till stället.",
      { inDialog: true },
    );
  }

  const reloadTodo = React.useCallback(async () => {
    await loadTodo();
    setHistory(null);
  }, [loadTodo]);

  // Frågan behåller sin text medan den stängs.
  const lastLinkTarget = React.useRef(linkTarget);
  if (linkTarget) lastLinkTarget.current = linkTarget;
  const shownLinkTarget = linkTarget ?? lastLinkTarget.current;
  // Kopplingen räknas som klar när ärendet inte längre står i kön.
  const linkDone = shownLinkTarget
    ? !shownLinkTarget.issue.items.some((item) =>
        todo.some((open) => open.workItemId === item.workItemId),
      )
    : false;

  if (access === "loading") {
    return (
      <div className="mx-auto max-w-3xl py-10">
        <Card className="flex items-center gap-3 rounded-2xl p-5 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Kontrollerar behörighet…
        </Card>
      </div>
    );
  }

  if (access !== "allowed") {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <Card className="rounded-2xl border-border/70 p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <h1 className="font-display text-xl font-semibold">Platsunderhåll</h1>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Den här ytan är endast tillgänglig för särskilt behöriga platsunderhållare.
              </p>
              <Button asChild variant="outline" className="mt-4">
                <Link to="/">Till Matrundan</Link>
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const activeGroups = groups.filter((group) => !group.waitingForOsm);
  const waitingGroups = groups.filter((group) => group.waitingForOsm);
  const activeCount = activeGroups.length;

  const renderRow = (group: (typeof groups)[number]) => (
    <button
      key={group.key}
      type="button"
      className={cn(
        "w-full p-4 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        selected?.key === group.key && "bg-accent/50",
        group.waitingForOsm && "opacity-75",
      )}
      onClick={() => {
        setSelectedKey(group.key);
        setMobileDetailOpen(true);
      }}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <span className="min-w-0 break-words text-sm font-medium">{group.name}</span>
      </div>
      <div className="mt-0.5 break-words text-xs text-muted-foreground">
        {itemLocation(group.lead) || "Adress saknas"}
      </div>
      <ul className="mt-2 space-y-1">
        {group.issues.map((issue) => (
          <li key={issue.key} className="flex min-w-0 items-start gap-2 text-xs leading-relaxed">
            <FieldIcon field={issue.field} />
            <span className="min-w-0">{issue.sentence}</span>
          </li>
        ))}
      </ul>
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-8 pt-2">
      <header className="space-y-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link to="/">
            <ArrowLeft className="h-4 w-4" /> Matrundan
          </Link>
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Wrench className="h-5 w-5 text-primary" />
              <h1 className="font-display text-2xl font-semibold sm:text-3xl">Platsunderhåll</h1>
            </div>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
              Ställen där platsdatan behöver en kontroll. Här visas aldrig grupper, medlemmar eller
              privata kommentarer.
            </p>
            {summary?.finishedAt ? (
              <p
                className="mt-1 text-xs text-muted-foreground"
                data-testid="reverification-summary"
              >
                Senaste automatiska kontroll {formatDate(summary.finishedAt)}: {summary.checked}{" "}
                {summary.checked === 1 ? "ställe" : "ställen"}, {summary.improved} förbättrade
                {summary.failed > 0 ? `, ${summary.failed} gick inte att nå` : ""}.
              </p>
            ) : null}
          </div>
          {demo ? (
            <Badge variant="outline" className="w-fit shrink-0 rounded-full">
              Fiktiv demodata för utveckling
            </Badge>
          ) : null}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Vy">
        {(["todo", "history"] as const).map((value) => (
          <Button
            key={value}
            type="button"
            role="tab"
            aria-selected={scope === value}
            variant={scope === value ? "default" : "outline"}
            className="min-h-11 rounded-xl"
            onClick={() => setScope(value)}
          >
            {value === "todo" ? "Att göra" : "Historik"}
            {value === "todo" ? (
              <Badge
                variant={scope === value ? "secondary" : "outline"}
                className="ml-1 rounded-full px-1.5"
              >
                {activeCount}
              </Badge>
            ) : null}
          </Button>
        ))}
      </div>

      {scope === "history" ? (
        <HistoryList items={history} />
      ) : (
        <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <section className="min-w-0 space-y-2" aria-label="Att göra">
            {groups.length === 0 ? (
              <Card className="rounded-2xl border-border/70 p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                  <div>
                    <div className="font-medium">Inget att göra just nu</div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Nya ärenden dyker upp här när något behöver kontrolleras.
                    </p>
                  </div>
                </div>
              </Card>
            ) : (
              <>
                {activeGroups.length > 0 ? (
                  <Card className="divide-y divide-border/60 overflow-hidden rounded-2xl border-border/70 p-0">
                    {activeGroups.map((group) => renderRow(group))}
                  </Card>
                ) : (
                  <p className="px-1 text-sm text-muted-foreground">
                    Inget behöver göras nu. Ärendena nedan väntar på OpenStreetMap.
                  </p>
                )}
                {waitingGroups.length > 0 ? (
                  <div className="space-y-2 pt-2">
                    <h2 className="px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Väntar på OpenStreetMap ({waitingGroups.length})
                    </h2>
                    <Card className="divide-y divide-border/60 overflow-hidden rounded-2xl border-border/70 p-0">
                      {waitingGroups.map((group) => renderRow(group))}
                    </Card>
                  </div>
                ) : null}
              </>
            )}
          </section>

          <section
            className={cn(
              "min-w-0 lg:sticky lg:top-20 lg:self-start",
              selected && mobileDetailOpen
                ? "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-[60] max-lg:max-h-[88dvh] max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:rounded-t-2xl max-lg:border-t max-lg:border-border max-lg:bg-background max-lg:p-3 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:shadow-[0_-10px_30px_rgba(0,0,0,0.22)]"
                : "max-lg:hidden",
            )}
            aria-label="Ställe att kontrollera"
          >
            {selected ? (
              <PlaceDetail
                group={selected}
                busyIssue={busyIssue}
                dismissIssue={dismissIssue}
                providerMatches={providerMatches}
                providerLoading={providerLoading}
                onClose={() => setMobileDetailOpen(false)}
                onResolve={resolveIssue}
                onWaitForOsm={waitForOsm}
                onDismissStart={setDismissIssue}
                onDismiss={dismiss}
                onDecide={decide}
                onSearchMatches={searchMatches}
                onLink={(issue, match) => setLinkTarget({ issue, match })}
              />
            ) : (
              <Card className="rounded-2xl border-border/70 p-5 text-sm text-muted-foreground">
                Välj ett ställe i listan.
              </Card>
            )}
          </section>
        </div>
      )}

      {shownLinkTarget ? (
        <ConfirmActionDialog
          open={Boolean(linkTarget)}
          onOpenChange={(open) => !open && setLinkTarget(null)}
          // Försöket hör till ärendet, inte till kartträffen: ett ärende kopplas
          // bara en gång, och en annan träff väntar tills utfallet är känt.
          subjectKey={`link:${shownLinkTarget.issue.key}`}
          title="Koppla kartträffen?"
          description={`Bekräfta att ${shownLinkTarget.issue.items[0].name} och ${shownLinkTarget.match.name} är samma ställe. Besök och gruppdata påverkas inte.`}
          actionLabel="Koppla"
          pendingLabel="Kopplar…"
          run={() => confirmLink(shownLinkTarget)}
          done={linkDone}
          reconcile={demo ? undefined : reloadTodo}
          onDone={() => setLinkTarget(null)}
          doneMessage="Kartträffen är kopplad till stället."
          failMessage="Ärendet kunde inte uppdateras."
        />
      ) : null}
    </div>
  );
}

function PlaceDetail({
  group,
  busyIssue,
  dismissIssue,
  providerMatches,
  providerLoading,
  onClose,
  onResolve,
  onWaitForOsm,
  onDismissStart,
  onDismiss,
  onDecide,
  onSearchMatches,
  onLink,
}: {
  group: MaintenancePlaceGroup;
  busyIssue: string | null;
  dismissIssue: string | null;
  providerMatches: PlaceMaintenanceProviderMatch[];
  providerLoading: boolean;
  onClose: () => void;
  onResolve: (issue: MaintenanceIssue) => void;
  onWaitForOsm: (issue: MaintenanceIssue) => void;
  onDismissStart: (key: string | null) => void;
  onDismiss: (issue: MaintenanceIssue, reason: PlaceMaintenanceDismissalReason) => void;
  onDecide: (issue: MaintenanceIssue, decision: PlaceFactConflictDecision) => void;
  onSearchMatches: (issue: MaintenanceIssue) => void;
  onLink: (issue: MaintenanceIssue, match: PlaceMaintenanceProviderMatch) => void;
}) {
  const lead = group.lead;
  const editUrl = osmEditUrl(lead);

  return (
    <>
      <div className="sticky top-0 z-10 -mx-3 mb-2 flex items-center justify-end border-b border-border/60 bg-background/95 px-3 pb-2 backdrop-blur lg:hidden">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-mr-2 min-h-11"
          onClick={onClose}
        >
          <ArrowLeft className="h-4 w-4" /> Till listan
        </Button>
      </div>
      <Card className="min-w-0 space-y-4 rounded-2xl border-border/70 p-4 sm:p-5">
        <div className="min-w-0">
          <h2 className="break-words font-display text-xl font-semibold">{group.name}</h2>
          <div className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {lead.category ? <div>{CATEGORY_LABEL[lead.category]}</div> : null}
            <div className="break-words">{itemLocation(lead) || "Adress saknas"}</div>
          </div>
        </div>

        {group.issues.map((issue) => {
          const busy = busyIssue === issue.key;
          const anyBusy = Boolean(busyIssue);
          const sentence = issueSentence(issue.issueCategory, issue.field, issue.reportCount);
          return (
            <section
              key={issue.key}
              className="space-y-3 rounded-2xl border border-border/70 bg-muted/15 p-3"
              aria-label={sentence}
            >
              <div className="flex min-w-0 items-start gap-2">
                <FieldIcon field={issue.field} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium leading-snug">{sentence}</p>
                  {issue.waitingForOsm ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {issue.autoCloses
                        ? "Väntar på OpenStreetMap. Stängs automatiskt när ändringen syns i kartdatan."
                        : "Väntar på OpenStreetMap. Markera som klart när ändringen syns i kartdatan."}
                    </p>
                  ) : null}
                  {issue.items.find((item) => item.osmNote?.url)?.osmNote?.url ? (
                    <a
                      href={issue.items.find((item) => item.osmNote?.url)!.osmNote!.url!}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Visa anteckningen i OpenStreetMap
                    </a>
                  ) : null}
                </div>
              </div>

              <IssueComparison issue={issue} />

              {issue.primaryAction === "decide_source_conflict" ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={anyBusy}
                    onClick={() => onDecide(issue, "use_matrundan")}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Matrundans uppgift stämmer
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={anyBusy}
                    onClick={() => onDecide(issue, "use_source")}
                  >
                    OpenStreetMap stämmer
                  </Button>
                </div>
              ) : issue.primaryAction === "decide_shared_conflict" ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={anyBusy}
                    onClick={() => onDecide(issue, "use_matrundan")}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Den nya stämmer
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={anyBusy}
                    onClick={() => onDecide(issue, "keep_current")}
                  >
                    Behåll nuvarande
                  </Button>
                </div>
              ) : issue.primaryAction === "link_source" ? (
                <div className="space-y-2">
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={anyBusy || providerLoading}
                    onClick={() => onSearchMatches(issue)}
                  >
                    {providerLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    Sök kartträff att koppla
                  </Button>
                  {providerMatches.map((match) => (
                    <div
                      key={match.providerPlaceId}
                      className="flex min-w-0 flex-col gap-2 rounded-xl border border-border/70 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="break-words text-sm font-medium">{match.name}</div>
                        <div className="break-words text-xs text-muted-foreground">
                          {[match.address, match.city].filter(Boolean).join(" · ")}
                          {match.distanceKm != null
                            ? ` · ${Math.round(match.distanceKm * 1000)} m bort`
                            : ""}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-11 shrink-0"
                        disabled={anyBusy}
                        onClick={() => onLink(issue, match)}
                      >
                        Koppla
                      </Button>
                    </div>
                  ))}
                </div>
              ) : editUrl ? (
                <Button asChild className="min-h-11 w-full sm:w-auto">
                  <a href={editUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" /> Öppna i OpenStreetMap
                  </a>
                </Button>
              ) : null}

              {dismissIssue === issue.key ? (
                <DismissChoices
                  busy={anyBusy}
                  onChoose={(reason) => onDismiss(issue, reason)}
                  onCancel={() => onDismissStart(null)}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
                  {issue.primaryAction === "open_osm" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-11"
                      disabled={anyBusy}
                      onClick={() => onResolve(issue)}
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      <CheckCircle2 className="h-4 w-4" /> Klar
                    </Button>
                  ) : null}
                  {!issue.waitingForOsm &&
                  (issue.primaryAction === "open_osm" || issue.primaryAction === "link_source") ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-11"
                      disabled={anyBusy}
                      onClick={() => onWaitForOsm(issue)}
                    >
                      Väntar på OpenStreetMap
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ml-auto min-h-11 text-muted-foreground"
                    disabled={anyBusy}
                    onClick={() => onDismissStart(issue.key)}
                  >
                    Avstå
                  </Button>
                </div>
              )}
            </section>
          );
        })}

        {lead.osmNote?.url ? (
          <a
            href={lead.osmNote.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            Befintlig OSM-anteckning <ExternalLink className="h-3 w-3" />
          </a>
        ) : null}

        {lead.lat != null && lead.lng != null ? (
          <PlaceMap
            items={[
              {
                id: lead.placeId ?? lead.workItemId,
                name: lead.name,
                lat: lead.lat,
                lng: lead.lng,
                category: lead.category ?? undefined,
                eyebrow: lead.category ? CATEGORY_LABEL[lead.category] : "Rapporterad kartträff",
                description: itemLocation(lead),
              },
            ]}
            selectedId={lead.placeId ?? lead.workItemId}
            center={{ lat: lead.lat, lng: lead.lng }}
            className="min-h-[220px]"
            ariaLabel={`Position för ${lead.name}`}
          />
        ) : null}
      </Card>
    </>
  );
}

function HistoryList({ items }: { items: PlaceMaintenanceWorkItem[] | null }) {
  if (!items) {
    return (
      <Card className="flex items-center gap-3 rounded-2xl p-5 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Läser historik…
      </Card>
    );
  }
  if (items.length === 0) {
    return (
      <Card className="rounded-2xl border-border/70 p-5 text-sm text-muted-foreground">
        Inga avslutade ärenden ännu.
      </Card>
    );
  }
  // Samma ställe, ärendetyp, fält och utfall samma dag visas som en rad med antal.
  const rows: { item: PlaceMaintenanceWorkItem; count: number }[] = [];
  const byKey = new Map<string, { item: PlaceMaintenanceWorkItem; count: number }>();
  for (const item of items) {
    const key = [
      item.placeId ?? `${item.name}|${item.address ?? ""}|${item.city ?? ""}`,
      item.issueCategory,
      item.field ?? "",
      item.status,
      item.dismissalReason ?? "",
      item.resolution ?? "",
      formatDate(item.resolvedAt),
    ].join("|");
    const existing = byKey.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }
    const row = { item, count: 1 };
    byKey.set(key, row);
    rows.push(row);
  }
  return (
    <Card className="divide-y divide-border/60 overflow-hidden rounded-2xl border-border/70 p-0">
      {rows.map(({ item, count }) => {
        const field =
          item.field ??
          (item.issueCategory === "wrong_website"
            ? "website"
            : item.issueCategory === "wrong_opening_hours"
              ? "opening_hours"
              : null);
        const outcome =
          item.status === "dismissed"
            ? `Avstått ${formatDate(item.resolvedAt)}${
                item.dismissalReason
                  ? `: ${PLACE_MAINTENANCE_DISMISSAL_LABEL[item.dismissalReason].toLocaleLowerCase("sv-SE")}`
                  : ""
              }`
            : `Löst ${formatDate(item.resolvedAt)}${item.resolution ? `: ${item.resolution}` : ""}`;
        return (
          <div key={`${item.kind}:${item.workItemId}`} className="space-y-1 p-4">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <span className="min-w-0 break-words text-sm font-medium">{item.name}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {formatDate(item.createdAt)}
              </span>
            </div>
            <div className="flex min-w-0 items-start gap-2 text-xs">
              <FieldIcon field={field} />
              <span className="min-w-0">
                {issueSentence(
                  item.issueCategory,
                  field,
                  item.kind === "reported_error" ? count : 1,
                )}
                {count > 1 && item.kind !== "reported_error" ? ` (${count} gånger)` : ""}
              </span>
            </div>
            <div className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{outcome}</div>
          </div>
        );
      })}
    </Card>
  );
}
