"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";

export type DialogSize = "sm" | "md" | "lg" | "xl" | "2xl";
export type DialogTone = "neutral" | "brand" | "success" | "warning" | "danger";

const SIZE_CLASSES: Record<DialogSize, string> = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-4xl",
  "2xl": "sm:max-w-5xl",
};

export const DIALOG_TONE_ICON_STYLES: Record<DialogTone, string> = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200/80",
  brand: "bg-indigo-50 text-indigo-600 border-indigo-200/80",
  success: "bg-emerald-50 text-emerald-600 border-emerald-200/80",
  warning: "bg-amber-50 text-amber-600 border-amber-200/80",
  danger: "bg-rose-50 text-rose-600 border-rose-200/80",
};

interface AppDialogContextValue {
  onClose: () => void;
  dismissible: boolean;
}

const AppDialogContext = React.createContext<AppDialogContextValue | null>(null);

function useAppDialogContext() {
  return React.useContext(AppDialogContext);
}

export interface AppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  size?: DialogSize;
  /**
   * When false, blocks backdrop click, Escape key dismissal, and disables/hides the header close button.
   * Useful while an async mutation (e.g. update, AI generation, save) is in progress.
   */
  dismissible?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Global themed modal dialog built on shadcn/Base UI primitives.
 * Renders a bottom-anchored sheet on mobile (<sm) and a centered modal on desktop (>=sm).
 */
export function AppDialog({
  open,
  onOpenChange,
  size = "lg",
  dismissible = true,
  className,
  children,
}: AppDialogProps) {
  const handleOpenChange = React.useCallback(
    (
      nextOpen: boolean,
      eventDetails: DialogPrimitive.Root.ChangeEventDetails
    ) => {
      if (!nextOpen && !dismissible) {
        eventDetails.cancel();
        return;
      }
      onOpenChange(nextOpen);
    },
    [dismissible, onOpenChange]
  );

  const handleClose = React.useCallback(() => {
    if (!dismissible) return;
    onOpenChange(false);
  }, [dismissible, onOpenChange]);

  const contextValue = React.useMemo(
    () => ({ onClose: handleClose, dismissible }),
    [handleClose, dismissible]
  );

  return (
    <AppDialogContext.Provider value={contextValue}>
      <Dialog
        open={open}
        onOpenChange={handleOpenChange}
        disablePointerDismissal={!dismissible}
      >
        <DialogPortal>
          <DialogOverlay />
          <DialogPrimitive.Popup
            data-slot="app-dialog-content"
            className={cn(
              "fixed z-50 flex flex-col overflow-hidden overscroll-contain bg-white text-slate-900 shadow-2xl ring-1 ring-slate-200/90 outline-none",
              "inset-x-0 bottom-0 max-h-[92dvh] w-full rounded-t-2xl rounded-b-none",
              "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:max-h-[88dvh] sm:rounded-2xl",
              SIZE_CLASSES[size],
              "duration-200 data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-4 sm:data-open:slide-in-from-bottom-0 sm:data-open:zoom-in-95",
              "data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-4 sm:data-closed:slide-out-to-bottom-0 sm:data-closed:zoom-out-95",
              className
            )}
          >
            {children}
          </DialogPrimitive.Popup>
        </DialogPortal>
      </Dialog>
    </AppDialogContext.Provider>
  );
}

export interface AppDialogHeaderProps {
  title: React.ReactNode;
  /**
   * Inline description text or inline elements (rendered inside `<DialogDescription>`, which outputs a `<p>`).
   */
  description?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: DialogTone;
  /** Optional status pill displayed next to the title. */
  badge?: React.ReactNode;
  /** Optional compact action controls displayed on the right before the close button. */
  actions?: React.ReactNode;
  showClose?: boolean;
  onClose?: () => void;
  className?: string;
}

export function AppDialogHeader({
  title,
  description,
  icon,
  tone = "neutral",
  badge,
  actions,
  showClose = true,
  onClose,
  className,
}: AppDialogHeaderProps) {
  const ctx = useAppDialogContext();
  const canClose = ctx ? ctx.dismissible : true;
  const handleClose = onClose ?? ctx?.onClose;

  return (
    <div
      data-slot="app-dialog-header"
      className={cn(
        "shrink-0 border-b border-slate-200/80 bg-white px-5 py-4 sm:px-6",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {icon && (
            <div
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-xl border sm:size-10",
                DIALOG_TONE_ICON_STYLES[tone]
              )}
            >
              {icon}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-base font-semibold tracking-tight text-slate-900 sm:text-[17px]">
                {title}
              </DialogTitle>
              {badge}
            </div>
            {description && (
              <DialogDescription className="mt-0.5 text-xs leading-relaxed text-slate-500 sm:text-[13px]">
                {description}
              </DialogDescription>
            )}
          </div>
        </div>

        {(actions || (showClose && canClose && handleClose)) && (
          <div className="flex shrink-0 items-center gap-1.5">
            {actions}
            {showClose && canClose && handleClose && (
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close dialog"
                className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export type AppDialogSubHeaderProps = React.ComponentProps<"div">;

export function AppDialogSubHeader({
  className,
  children,
  ...props
}: AppDialogSubHeaderProps) {
  return (
    <div
      data-slot="app-dialog-subheader"
      className={cn(
        "shrink-0 border-b border-slate-200/80 bg-slate-50/75 px-5 py-2.5 sm:px-6",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface AppDialogBodyProps extends React.ComponentProps<"div"> {
  padded?: boolean;
}

export function AppDialogBody({
  padded = true,
  className,
  children,
  ...props
}: AppDialogBodyProps) {
  return (
    <div
      data-slot="app-dialog-body"
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-contain custom-scrollbar",
        padded && "p-5 sm:p-6",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface AppDialogFooterProps extends React.ComponentProps<"div"> {
  /** Optional left-aligned metadata or status hint. */
  meta?: React.ReactNode;
}

export function AppDialogFooter({
  meta,
  className,
  children,
  ...props
}: AppDialogFooterProps) {
  return (
    <div
      data-slot="app-dialog-footer"
      className={cn(
        "shrink-0 border-t border-slate-200/80 bg-slate-50/80 px-5 py-3.5 sm:px-6",
        "flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
      {...props}
    >
      {meta ? (
        <div className="min-w-0 text-xs text-slate-500">{meta}</div>
      ) : (
        <div className="hidden sm:block" />
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 sm:ml-auto">
        {children}
      </div>
    </div>
  );
}
