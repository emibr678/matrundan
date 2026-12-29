"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

import { withLayerFocusReturn, withLayerStartFocus } from "./layer-focus-return";
import {
  LayerBody,
  LayerCloseProvider,
  LayerFooter,
  LayerHeader,
  layerCloseButtonClass,
  layerDimClass,
  layerTitleClass,
} from "./layer-parts";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    data-layer-dim=""
    className={cn(layerDimClass, className)}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    onCloseButtonClick?: React.MouseEventHandler<HTMLButtonElement>;
    closeButtonDisabled?: boolean;
  }
>(({ className, children, onCloseButtonClick, closeButtonDisabled, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        "fixed top-[50%] left-[50%] z-50 flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] flex-col overflow-x-hidden overflow-y-auto rounded-3xl border border-border/70 bg-background text-foreground shadow-xl outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 sm:max-h-[calc(100dvh-3rem)]",
        className,
      )}
      {...withLayerFocusReturn(withLayerStartFocus(props))}
    >
      <LayerCloseProvider
        close={
          <DialogPrimitive.Close
            onClick={onCloseButtonClick}
            disabled={closeButtonDisabled}
            className={layerCloseButtonClass}
          >
            <X className="h-5 w-5" aria-hidden />
            <span className="sr-only">Stäng</span>
          </DialogPrimitive.Close>
        }
      >
        {(fallbackClose) => (
          <>
            {children}
            {fallbackClose ? (
              <div className="absolute top-2 right-2 z-10">{fallbackClose}</div>
            ) : null}
          </>
        )}
      </LayerCloseProvider>
    </DialogPrimitive.Content>
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = LayerHeader;
const DialogBody = LayerBody;
const DialogFooter = LayerFooter;

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    tabIndex={-1}
    data-layer-title=""
    className={cn(layerTitleClass, className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
