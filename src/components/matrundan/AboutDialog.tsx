import * as React from "react";
import { AboutContent } from "@/components/matrundan/AboutContent";
import { MatrundanBrand } from "@/components/matrundan/MatrundanBrand";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { APP_NAME, APP_VERSION, APP_VERSION_DATE } from "@/lib/matrundan/version";

/**
 * Publik dialog för Om Matrundan. Det faktiska innehållet delas med
 * inställningssidan genom AboutContent.
 */
export function AboutDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-3">
            <MatrundanBrand variant="mark" size="lg" />
            <div className="min-w-[9rem] flex-1">
              <DialogTitle>Om {APP_NAME}</DialogTitle>
              <DialogDescription>
                {APP_NAME} {APP_VERSION} · {APP_VERSION_DATE}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <DialogBody>
          <AboutContent />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
