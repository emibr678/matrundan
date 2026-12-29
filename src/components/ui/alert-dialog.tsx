import * as React from "react";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

import { withLayerFocusReturn, withLayerStartFocus } from "./layer-focus-return";
import { layerDimClass, layerTitleClass, useLayerScrollEdges } from "./layer-parts";

const AlertDialog = AlertDialogPrimitive.Root;

const AlertDialogTrigger = AlertDialogPrimitive.Trigger;

const AlertDialogPortal = AlertDialogPrimitive.Portal;

const AlertDialogOverlay = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Overlay
    data-layer-dim=""
    className={cn(layerDimClass, className)}
    {...props}
    ref={ref}
  />
));
AlertDialogOverlay.displayName = AlertDialogPrimitive.Overlay.displayName;

/**
 * En fråga är ett flytande kort utan kryss (Issue #578). Allt utom
 * knappraden scrollar, så att knapparna går att nå även med stor text eller
 * låg höjd. Startfokus ligger på Avbryt, eller på rubriken när frågan saknar
 * Avbryt.
 */
function AlertDialogScroll({ children }: { children: React.ReactNode }) {
  const ref = useLayerScrollEdges<HTMLDivElement>();
  return (
    <div
      ref={ref}
      data-layer-scroll=""
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto overscroll-contain px-5 pt-5 pb-2 sm:px-6 sm:pt-6"
    >
      {children}
    </div>
  );
}

const AlertDialogContent = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Content>
>(({ className, children, ...props }, ref) => {
  const parts = React.Children.toArray(children);
  const footers = parts.filter(
    (child) => React.isValidElement(child) && child.type === AlertDialogFooter,
  );
  const rest = parts.filter((child) => !footers.includes(child));
  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Content
        ref={ref}
        className={cn(
          "fixed top-[50%] left-[50%] z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-3xl border border-border/70 bg-background text-foreground shadow-xl outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
          className,
        )}
        {...withLayerFocusReturn(
          withLayerStartFocus(props, {
            keepDefaultWhen: (content) => content.querySelector("[data-layer-cancel]") != null,
          }),
        )}
      >
        <AlertDialogScroll>{rest}</AlertDialogScroll>
        {footers}
      </AlertDialogPrimitive.Content>
    </AlertDialogPortal>
  );
});
AlertDialogContent.displayName = AlertDialogPrimitive.Content.displayName;

const AlertDialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-2 text-left", className)} {...props} />
);
AlertDialogHeader.displayName = "AlertDialogHeader";

/**
 * `row`: säker handling först och verbet efter, sida vid sida när de ryms och
 * annars under varandra i samma ordning. `stack`: flera val under varandra i
 * läsordning, med huvudvalet först och Avbryt sist.
 */
const AlertDialogFooter = ({
  className,
  layout = "row",
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { layout?: "row" | "stack" }) => (
  <div
    data-layer-footer=""
    className={cn(
      "relative z-[1] flex shrink-0 gap-2 bg-background px-5 pt-3 pb-5 sm:px-6 sm:pb-6 *:min-h-11",
      layout === "row"
        ? "flex-wrap *:flex-[1_1_auto]"
        : "flex-col *:h-auto *:w-full *:py-2.5 *:whitespace-normal",
      className,
    )}
    {...props}
  />
);
AlertDialogFooter.displayName = "AlertDialogFooter";

const AlertDialogTitle = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Title
    ref={ref}
    tabIndex={-1}
    data-layer-title=""
    className={cn(layerTitleClass, className)}
    {...props}
  />
));
AlertDialogTitle.displayName = AlertDialogPrimitive.Title.displayName;

const AlertDialogDescription = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
));
AlertDialogDescription.displayName = AlertDialogPrimitive.Description.displayName;

const AlertDialogAction = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Action>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Action>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Action ref={ref} className={cn(buttonVariants(), className)} {...props} />
));
AlertDialogAction.displayName = AlertDialogPrimitive.Action.displayName;

const AlertDialogCancel = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Cancel>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Cancel>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Cancel
    ref={ref}
    data-layer-cancel=""
    className={cn(buttonVariants({ variant: "outline" }), className)}
    {...props}
  />
));
AlertDialogCancel.displayName = AlertDialogPrimitive.Cancel.displayName;

export {
  AlertDialog,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
};
