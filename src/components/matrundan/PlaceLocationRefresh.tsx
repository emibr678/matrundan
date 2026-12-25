import * as React from "react";
import {
  CheckCircle2,
  ChevronRight,
  Clock3,
  Globe2,
  Loader2,
  MapPin,
  PencilLine,
  RefreshCw,
} from "lucide-react";

import { OpeningHoursScheduleList } from "./PlacePracticalInfo";
import { usePlacePracticalInfo } from "./PlacePracticalInfoContext";
import { PlacePracticalInfoDialog, type PracticalInfoFocus } from "./PlacePracticalInfoDialog";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { openingHoursDaySummary, openingHoursForDate } from "@/lib/matrundan/opening-hours";
import { groupedOpeningHoursDeviations } from "@/lib/matrundan/opening-hours-diff";
import { placeLocationLabel } from "@/lib/matrundan/place-location-sync";
import { cn } from "@/lib/utils";

function FieldStatus({ kind }: { kind: "current" | "group" | "available" | "missing" }) {
  const content = {
    current: {
      icon: CheckCircle2,
      label: "Samma som i kartdatan",
      className: "text-muted-foreground",
    },
    group: {
      icon: PencilLine,
      label: "Ändrat i gruppen",
      className: "text-muted-foreground",
    },
    available: {
      icon: RefreshCw,
      label: "Ny uppgift finns",
      className: "text-mustard-foreground",
    },
    missing: {
      icon: CheckCircle2,
      label: "Ingen ny uppgift hittad",
      className: "text-muted-foreground",
    },
  }[kind];
  const Icon = content.icon;

  return (
    <div className={cn("flex items-center gap-1.5 text-xs font-medium", content.className)}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{content.label}</span>
    </div>
  );
}

function ComparisonValue({ label, value }: { label?: string; value: React.ReactNode }) {
  return (
    <div>
      {label ? <div className="text-[11px] font-medium text-muted-foreground">{label}</div> : null}
      <div className="mt-0.5 text-sm [overflow-wrap:anywhere]">{value}</div>
    </div>
  );
}

function InfoSection({
  icon: Icon,
  title,
  status,
  children,
  action,
}: {
  icon: typeof MapPin;
  title: string;
  status: React.ReactNode;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-2xl border border-border/70 bg-background/45 p-3">
      <div className="flex items-start gap-2">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium">{title}</h3>
          <div className="mt-1">{status}</div>
        </div>
      </div>
      <div className="grid gap-2 pl-6">{children}</div>
      {action ? <div className="pl-6">{action}</div> : null}
    </section>
  );
}

function EditButton({ focus }: { focus: PracticalInfoFocus }) {
  return (
    <PlacePracticalInfoDialog
      focus={focus}
      trigger={
        <Button type="button" size="sm" variant="ghost" className="min-h-11">
          <PencilLine className="h-4 w-4" /> Ändra
        </Button>
      }
    />
  );
}

function openingHoursSummary(
  schedule: ReturnType<typeof usePlacePracticalInfo>["openingHours"],
  timezone: string | null,
): string {
  if (!schedule) return "Ingen uppgift";
  return openingHoursDaySummary(openingHoursForDate(schedule, new Date(), timezone));
}

export function PlaceLocationRefresh() {
  const {
    effectivePlace,
    practicalInfo,
    details,
    resolved,
    websiteUrl,
    openingHours,
    websiteConflict,
    openingHoursConflict,
    hasExternalSource,
    canEdit,
    canApplyLocation,
    loading,
    refreshing,
    applyingLocation,
    error,
    locationDiff,
    loadExternalDetails,
    applyExternalPracticalInfo,
    applyExternalLocation,
  } = usePlacePracticalInfo();
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!open || details || loading || error || !hasExternalSource) return;
    void loadExternalDetails(false);
  }, [details, error, hasExternalSource, loadExternalDetails, loading, open]);

  if (!hasExternalSource) return null;

  // Raden visas bara för den som kan göra något åt det. Bladet ligger kvar tills
  // det stängs, även när den sista nyheten har använts.
  const hasNews = Boolean(
    (locationDiff?.hasChanges && canApplyLocation) ||
    (canEdit && (websiteConflict || openingHoursConflict)),
  );
  if (!hasNews && !open) return null;
  const currentLocationLabel = placeLocationLabel(effectivePlace) || "Ingen säker adress";
  const externalLocationLabel = details?.location
    ? placeLocationLabel(details.location)
    : "Ingen säker adress hittad";
  const currentWebsiteLabel = websiteUrl ?? "Ingen webbplats för gruppen";
  // Jämför med det gruppen skulle se utan eget val: källan eller en gemensam uppgift.
  const externalWebsite = websiteConflict ? resolved.website.fallback : details?.website;
  const externalWebsiteLabel = externalWebsite ?? "Ingen webbplats hittad";
  const externalOpeningHours = openingHoursConflict
    ? resolved.openingHours.fallback
    : (details?.openingHours ?? null);
  const currentOpeningHoursLabel = openingHoursSummary(openingHours, details?.timezone ?? null);
  const externalOpeningHoursLabel = openingHoursSummary(
    externalOpeningHours,
    details?.timezone ?? null,
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          data-testid="place-info-check-trigger"
          className="flex min-h-11 w-full items-center gap-2 border-t border-border/60 px-3 text-left text-sm font-medium transition-colors hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span aria-hidden="true" className="mx-1 h-2 w-2 shrink-0 rounded-full bg-mustard" />
          <span className="min-w-0 flex-1">Nya uppgifter finns</span>
          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </SheetTrigger>

      <SheetContent
        side="bottom"
        className="max-h-[88vh] overflow-y-auto rounded-t-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5 sm:mx-auto sm:max-w-lg"
        data-testid="place-info-check-sheet"
      >
        <SheetHeader className="pr-8 text-left">
          <SheetTitle>Kontrollera uppgifter</SheetTitle>
          <SheetDescription>
            {loading && !details
              ? "Vi letar efter ny information om stället. Inget ändras automatiskt."
              : "Det gruppen ser jämförs med kartdatan. Inget ändras automatiskt."}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-3">
          {loading && !details ? (
            <div className="flex min-h-11 items-center gap-2 rounded-2xl bg-muted/45 px-3 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Kontrollerar uppgifterna…
            </div>
          ) : null}

          {error ? (
            <p
              role="status"
              className="rounded-2xl bg-muted/45 px-3 py-3 text-sm text-muted-foreground"
            >
              {error}
            </p>
          ) : null}

          {details ? (
            <>
              <InfoSection
                icon={MapPin}
                title="Adress och kartposition"
                status={
                  locationDiff?.hasChanges ? (
                    <FieldStatus kind="available" />
                  ) : details.location ? (
                    <FieldStatus kind="current" />
                  ) : (
                    <FieldStatus kind="missing" />
                  )
                }
                action={
                  locationDiff?.hasChanges && details.location ? (
                    canApplyLocation ? (
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-11"
                        disabled={applyingLocation}
                        onClick={() => void applyExternalLocation()}
                      >
                        {applyingLocation ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        Använd ny adress
                      </Button>
                    ) : (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        En ägare eller administratör kan använda den hittade adressen och
                        kartpositionen.
                      </p>
                    )
                  ) : undefined
                }
              >
                {locationDiff?.hasChanges || !details.location ? (
                  <>
                    <ComparisonValue label="I Matrundan" value={currentLocationLabel} />
                    <ComparisonValue label="Hittad adress" value={externalLocationLabel} />
                  </>
                ) : (
                  <ComparisonValue value={currentLocationLabel} />
                )}
              </InfoSection>

              <InfoSection
                icon={Globe2}
                title="Webbplats"
                status={
                  websiteConflict ? (
                    <FieldStatus kind="available" />
                  ) : practicalInfo.websiteOverride ? (
                    <FieldStatus kind="group" />
                  ) : details.website ? (
                    <FieldStatus kind="current" />
                  ) : (
                    <FieldStatus kind="missing" />
                  )
                }
                action={
                  canEdit ? (
                    <div className="flex flex-wrap gap-2">
                      {websiteConflict ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="min-h-11"
                          onClick={() => void applyExternalPracticalInfo("website")}
                        >
                          Använd hittad webbplats
                        </Button>
                      ) : null}
                      <EditButton focus="website" />
                    </div>
                  ) : websiteConflict ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Den här uppgiften kan ändras när gruppen är aktiv.
                    </p>
                  ) : undefined
                }
              >
                {websiteConflict || (externalWebsite ?? null) !== (websiteUrl ?? null) ? (
                  <>
                    <ComparisonValue label="Gruppen använder" value={currentWebsiteLabel} />
                    <ComparisonValue label="Hittad webbplats" value={externalWebsiteLabel} />
                  </>
                ) : (
                  <ComparisonValue value={currentWebsiteLabel} />
                )}
              </InfoSection>

              <InfoSection
                icon={Clock3}
                title="Öppettider"
                status={
                  openingHoursConflict ? (
                    <FieldStatus kind="available" />
                  ) : practicalInfo.openingHoursOverride ? (
                    <FieldStatus kind="group" />
                  ) : details.openingHours ? (
                    <FieldStatus kind="current" />
                  ) : (
                    <FieldStatus kind="missing" />
                  )
                }
                action={
                  canEdit ? (
                    <div className="flex flex-wrap gap-2">
                      {openingHoursConflict ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="min-h-11"
                          onClick={() => void applyExternalPracticalInfo("opening_hours")}
                        >
                          Använd hittade öppettider
                        </Button>
                      ) : null}
                      <EditButton focus="opening_hours" />
                    </div>
                  ) : openingHoursConflict ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      De här uppgifterna kan ändras när gruppen är aktiv.
                    </p>
                  ) : undefined
                }
              >
                {openingHoursConflict && openingHours && externalOpeningHours ? (
                  <>
                    <div>
                      <div className="text-[11px] font-medium text-muted-foreground">
                        Skiljer sig
                      </div>
                      <dl className="mt-1 space-y-1.5 text-sm">
                        {groupedOpeningHoursDeviations(openingHours, externalOpeningHours).map(
                          (day) => (
                            <div key={day.key} className="grid gap-0.5">
                              <dt className="font-medium">{day.label}</dt>
                              <dd className="text-muted-foreground [overflow-wrap:anywhere]">
                                Gruppen: {day.left} · Hittat: {day.right}
                              </dd>
                            </div>
                          ),
                        )}
                      </dl>
                    </div>
                    <details className="group">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center text-xs font-medium text-primary marker:content-none">
                        Visa hela veckan
                      </summary>
                      <div className="grid gap-2">
                        <ComparisonValue
                          label="Gruppen använder"
                          value={
                            <OpeningHoursScheduleList
                              schedule={openingHours}
                              timezone={details.timezone ?? null}
                            />
                          }
                        />
                        <ComparisonValue
                          label="Hittade öppettider"
                          value={
                            <OpeningHoursScheduleList
                              schedule={externalOpeningHours}
                              timezone={details.timezone ?? null}
                            />
                          }
                        />
                      </div>
                    </details>
                  </>
                ) : currentOpeningHoursLabel === externalOpeningHoursLabel ? (
                  <ComparisonValue label="I dag" value={currentOpeningHoursLabel} />
                ) : (
                  <>
                    <ComparisonValue
                      label="Gruppen använder idag"
                      value={currentOpeningHoursLabel}
                    />
                    <ComparisonValue label="Hittade öppettider" value={externalOpeningHoursLabel} />
                  </>
                )}
              </InfoSection>
            </>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            disabled={refreshing || loading || applyingLocation}
            onClick={() => void loadExternalDetails(true)}
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Sök igen
          </Button>

          {details?.attribution ? (
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {details.attribution}
            </p>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
