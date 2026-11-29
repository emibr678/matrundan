/** Temporary, staging-only study on diagnostics/hybrid-quality-526.
 * No automatic requests, writes, raw payloads or group identifiers in export.
 * Never merge this branch. Compare the SAME live provider response with and without OSM.
 */
import * as React from "react";
import { IS_STAGING } from "@/lib/app-environment";
import { useSession } from "@/lib/matrundan/session";
import {
  searchOsmCatalogue,
  searchPlaceDiscovery,
} from "@/lib/matrundan/geoapify.functions";
import { osmCatalogueSuggestion } from "@/lib/matrundan/osm-search-v2";
import { mergeHybridPreviewResults } from "@/lib/matrundan/osm-staging-preview";
import { rankNewPlaceSearchPage } from "@/lib/matrundan/place-search-pagination";
import { searchConceptById } from "@/lib/matrundan/search-catalogue";
import type { PlaceSuggestion } from "@/lib/matrundan/places-provider";
import type { SearchRadiusKm } from "@/lib/matrundan/types";

const centers = {
  sodermalm: { id: "sodermalm", label: "Södermalm", lat: 59.3143, lng: 18.0732 },
  enskede: { id: "enskede", label: "Enskede", lat: 59.284, lng: 18.087 },
  goteborg: { id: "goteborg", label: "Göteborg", lat: 57.6998, lng: 11.9523 },
  malmo: { id: "malmo", label: "Malmö", lat: 55.5955, lng: 13.0014 },
  uppsala: { id: "uppsala", label: "Uppsala", lat: 59.8581, lng: 17.6386 },
  varnamo: { id: "varnamo", label: "Värnamo", lat: 57.186, lng: 14.041 },
};

const jobs: {
  filter: string;
  areas: (keyof typeof centers)[];
  radius: SearchRadiusKm;
}[] = [
  { filter: "specialty:pasta", areas: ["sodermalm"], radius: 2 },
  { filter: "specialty:pasta", areas: ["sodermalm"], radius: 5 },
  { filter: "specialty:falafel", areas: ["varnamo"], radius: 2 },
  { filter: "specialty:falafel", areas: ["malmo"], radius: 2 },
  { filter: "specialty:ramen", areas: ["sodermalm"], radius: 2 },
  { filter: "specialty:pizza", areas: ["enskede"], radius: 2 },
  { filter: "specialty:fika", areas: ["malmo"], radius: 2 },
  { filter: "search:vegan-only", areas: ["goteborg"], radius: 2 },
  { filter: "category:restaurang", areas: ["sodermalm", "enskede"], radius: 3 },
  { filter: "category:snabbmat", areas: ["varnamo"], radius: 2 },
];

function publicRow(row: PlaceSuggestion) {
  return {
    name: row.name,
    provider: row.provider,
    externalId: row.externalId,
    osmKey: row.searchIdentityKey?.startsWith("osm:") ? row.searchIdentityKey : null,
    category: row.category,
    distanceKm: row.distanceKm,
    lat: row.lat,
    lng: row.lng,
    evidence: row.searchEvidence
      ? {
          kind: row.searchEvidence.kind,
          intentId: row.searchEvidence.intentId,
          relatedId: "relatedId" in row.searchEvidence ? row.searchEvidence.relatedId : undefined,
        }
      : null,
  };
}

async function measured<T>(run: () => Promise<T>) {
  const start = performance.now();
  const data = await run();
  return { data, ms: Math.round(performance.now() - start) };
}

async function runJob(job: (typeof jobs)[number], groupId: string) {
  const concept = searchConceptById(job.filter);
  if (!concept) throw new Error("Okänt sökval.");
  const areas = job.areas.map((id) => ({ ...centers[id], searchMode: "point" as const }));
  const [geo, osm] = await Promise.allSettled([
    measured(() =>
      searchPlaceDiscovery({
        data: {
          groupId,
          text: concept.label,
          selectedFilter: { kind: concept.kind, id: concept.id },
          intentMode: "auto",
          centers: areas,
          radiusKm: job.radius,
          limit: 20,
          searchPhase: "complete",
          providerRequestLimit: 25,
          providerCreditLimit: 40,
        },
      }),
    ),
    measured(() =>
      searchOsmCatalogue({
        data: {
          groupId,
          centers: areas,
          radiusKm: job.radius,
          filterId: job.filter,
          cursor: null,
        },
      }),
    ),
  ]);
  const geoRows =
    geo.status === "fulfilled"
      ? rankNewPlaceSearchPage(
          geo.value.data.results.filter(
            (row) => row.kind === "provider" && row.provider === "geoapify",
          ),
          "",
        )
      : [];
  const osmRows =
    osm.status === "fulfilled"
      ? osm.value.data.page.results.map((row) => osmCatalogueSuggestion(row, job.filter, areas))
      : [];
  const hybrid = mergeHybridPreviewResults(geoRows, osmRows, "");
  return {
    job,
    label: concept.label,
    geoStatus: geo.status,
    osmStatus: osm.status,
    geoMs: geo.status === "fulfilled" ? geo.value.ms : null,
    osmMs: osm.status === "fulfilled" ? osm.value.ms : null,
    geoBudget: geo.status === "fulfilled" ? geo.value.data.budgetUsage : null,
    osmBudget: osm.status === "fulfilled" ? osm.value.data.budgetUsage : null,
    geoIncomplete:
      geo.status !== "fulfilled" ||
      geo.value.data.failedAreaIds.length > 0 ||
      geo.value.data.budgetUsage.limited,
    osmIncomplete: osm.status !== "fulfilled" || osm.value.data.failedAreaIds.length > 0,
    geoHasMore: geo.status === "fulfilled" ? geo.value.data.hasMore : null,
    osmHasMore: osm.status === "fulfilled" ? osm.value.data.page.hasMore : null,
    generation: osm.status === "fulfilled" ? osm.value.data.page.generation : null,
    geo: geoRows.map(publicRow),
    osm: osmRows.map(publicRow),
    hybrid: hybrid.slice(0, 20).map(publicRow),
    hybridTotal: hybrid.length,
    exactOverlap: geoRows.length + osmRows.length - hybrid.length,
  };
}

type Receipt = Awaited<ReturnType<typeof runJob>>;

export function HybridQualityProbe() {
  const { activeGroupId, mode, user } = useSession();
  const allowed = IS_STAGING && mode === "live" && Boolean(user && activeGroupId);
  const [receipts, setReceipts] = React.useState<Receipt[]>([]);
  const [running, setRunning] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const started = React.useRef(false);
  const cancel = React.useRef(false);
  const scope = React.useRef(activeGroupId);
  scope.current = activeGroupId;
  React.useEffect(() => {
    cancel.current = false;
    return () => {
      cancel.current = true;
    };
  }, []);

  async function run() {
    if (!allowed || !activeGroupId || started.current) return;
    started.current = true;
    setRunning(true);
    const groupId = activeGroupId;
    try {
      for (const job of jobs) {
        if (cancel.current || scope.current !== groupId) break;
        const receipt = await runJob(job, groupId);
        if (cancel.current || scope.current !== groupId) break;
        setReceipts((previous) => [...previous, receipt]);
        if (receipt.geoStatus === "rejected") {
          setMessage("Stoppat efter ett misslyckat Geoapify-anrop. Exportera delresultatet.");
          break;
        }
      }
    } catch {
      setMessage("Provet avbröts. Exportera delresultatet.");
    } finally {
      setRunning(false);
    }
  }

  function download() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            study: "hybrid-quality-526",
            release: import.meta.env.VITE_MATRUNDAN_RELEASE_SHA,
            candidate: "323f605bde1d5607035a60e3f4a9d44bf9aaab20",
            at: new Date().toISOString(),
            method:
              "Same live structured search response, public provider rows only, before and after actual hybrid merge. No group IDs, private rows or raw payloads.",
            attribution: "Geoapify och © OpenStreetMap-bidragsgivare",
            planned: jobs.length,
            rows: receipts,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "matrundan-hybrid-quality-526.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Tillfälligt sökprov</h1>
      <p className="text-sm">
        Jämför samma Geoapify-svar med och utan OSM. Tio fasta sökningar, inga platsändringar.
        Högst 400 reserverade Geoapify-krediter. Inga privata gruppuppgifter i exporten.
      </p>
      {!allowed && <p className="text-sm">Logga in i staging och välj en grupp först.</p>}
      <button
        className="min-h-11 w-full rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-50"
        disabled={!allowed || running || started.current}
        onClick={() => void run()}
      >
        Starta jämförelsen
      </button>
      <p role="status" className="text-sm">
        {receipts.length}/{jobs.length} sökningar. {running ? "Pågår…" : message}
      </p>
      {receipts.map((row, index) => (
        <div className="rounded-md border p-3 text-sm" key={index}>
          <p className="font-medium">
            {row.label} · {row.job.areas.join(", ")} · {row.job.radius} km
          </p>
          <p>
            Geoapify {row.geo.length} · OSM {row.osm.length} · Hybrid {row.hybridTotal}
          </p>
          {(row.geoIncomplete || row.osmIncomplete) && <p>Ofullständigt svar</p>}
        </div>
      ))}
      <button
        className="min-h-11 w-full rounded-md border px-4 py-2 font-medium disabled:opacity-50"
        disabled={running || receipts.length === 0}
        onClick={download}
      >
        Exportera testresultat
      </button>
      <p className="text-xs text-muted-foreground">
        Endast externa förslag före gruppens egna filter. Reserverade krediter är inte en
        fakturaavläsning. Datakällor: Geoapify och © OpenStreetMap-bidragsgivare.
      </p>
    </main>
  );
}
