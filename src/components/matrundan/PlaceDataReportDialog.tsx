import * as React from "react";
import { CircleAlert, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { usePlacePracticalInfo } from "./PlacePracticalInfoContext";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  createGroupPlaceDataReport,
  createLocalPlaceDataReport,
  type PlaceDataReportCategory,
} from "@/lib/matrundan/place-data-reports";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";
import type { Place } from "@/lib/matrundan/types";

/**
 * Det som inte går att ändra själv på sidan. Webbplats och öppettider ändras
 * med pennan. Stängt för gott syns direkt i gruppen; övriga val blir en rapport.
 * Valets text skickas också som rapportens beskrivning: den säger
 * allt, och ingen behöver skriva något som den som rättar inte får läsa.
 */
const REPORT_CHOICES = [
  { category: "closed_or_replaced", label: "Stället har stängt för gott" },
  { category: "wrong_name", label: "Namnet är fel" },
  { category: "wrong_address", label: "Adressen är fel" },
  { category: "duplicate", label: "Stället finns två gånger" },
] as const satisfies readonly { category: PlaceDataReportCategory; label: string }[];

type ReportChoice = (typeof REPORT_CHOICES)[number]["category"];

export function PlaceDataReportDialog({
  place,
  canClose,
}: {
  place: Place;
  /** Stället är aktivt i gruppen och går att märka som stängt. */
  canClose: boolean;
}) {
  const { mode, activeGroupId, exampleMode } = useSession();
  const { state, submitting } = useStore();
  const [open, setOpen] = React.useState(false);
  const [category, setCategory] = React.useState<ReportChoice | "">("");
  const [saving, setSaving] = React.useState(false);
  const radioName = React.useId();
  const { closed, setClosed } = usePlacePracticalInfo();
  const choices = REPORT_CHOICES.filter(
    (option) => option.category !== "closed_or_replaced" || (canClose && !closed),
  );
  const closing = category === "closed_or_replaced";
  const groupId = mode === "live" ? activeGroupId : state.group.id;
  const reporter = state.members.find((member) => member.id === state.currentUserId);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const choice = REPORT_CHOICES.find((option) => option.category === category);
    if (!choice) return;
    if (!groupId || !reporter) {
      toast.error("Rapporten kunde inte kopplas till gruppen.");
      return;
    }

    setSaving(true);
    if (closing) {
      try {
        await setClosed(true);
        toast.success("Tack! Nu syns det att stället har stängt.");
        setOpen(false);
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Det gick inte att spara. Försök igen.",
        );
      } finally {
        setSaving(false);
      }
      return;
    }
    try {
      const report = { category: choice.category, description: choice.label };
      const result =
        mode === "live"
          ? await createGroupPlaceDataReport(groupId, place.id, report)
          : createLocalPlaceDataReport(
              groupId,
              place,
              reporter,
              report,
              exampleMode ? "session" : "local",
            );
      window.dispatchEvent(new Event("matrundan:place-data-reports-changed"));
      if (result.created) {
        toast.success("Tack!", { description: "Vi har tagit emot rapporten." });
      } else {
        toast.success("Du har redan rapporterat det här för stället.");
      }
      setOpen(false);
    } catch (error) {
      // Tekniska fel visas inte rått; texten säger vad användaren kan göra.
      console.error("[Matrundan] kunde inte skicka platsrapport", error);
      toast.error("Rapporten kunde inte skickas just nu. Försök igen om en stund.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setCategory("");
        setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 justify-start px-1 text-left text-muted-foreground"
        >
          <CircleAlert className="h-4 w-4 shrink-0" />
          Rapportera fel
        </Button>
      </DialogTrigger>
      <DialogContent
        closeButtonDisabled={saving}
        className="flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-md sm:rounded-3xl sm:p-0 [&>button:last-child]:top-3 [&>button:last-child]:right-2 [&>button:last-child]:grid [&>button:last-child]:h-11 [&>button:last-child]:w-11 [&>button:last-child]:place-items-center"
      >
        <DialogHeader className="shrink-0 gap-1 space-y-0 px-5 pt-5 pr-14 pb-2 text-left sm:text-left">
          <DialogTitle className="font-display text-2xl">Rapportera fel</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">{place.name}</DialogDescription>
        </DialogHeader>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
            <fieldset className="divide-y divide-border/70">
              <legend className="sr-only">Vad är fel?</legend>
              {choices.map((option) => (
                <label
                  key={option.category}
                  className="flex min-h-13 cursor-pointer items-center gap-3 text-[15px]"
                >
                  <input
                    type="radio"
                    name={radioName}
                    value={option.category}
                    checked={category === option.category}
                    onChange={() => setCategory(option.category)}
                    className="h-5 w-5 shrink-0 cursor-pointer accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              {closing
                ? "Stället märks som stängt. Era besök och betyg finns kvar."
                : "Det kan dröja innan det rättas. Ingen ser vem som har rapporterat."}
            </p>
          </div>

          <DialogFooter className="shrink-0 border-t border-border/60 px-5 py-3 sm:space-x-0">
            <Button
              type="submit"
              size="lg"
              className="h-12 w-full text-base"
              disabled={!category || saving || submitting}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {closing ? "Spara" : "Skicka"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
