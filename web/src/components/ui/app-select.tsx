"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface AppSelectOption {
  value: string;
  label: React.ReactNode;
  /** Small second line under the label in the list. */
  description?: React.ReactNode;
  disabled?: boolean;
}

export interface AppSelectGroup {
  label: string;
  options: AppSelectOption[];
}

interface AppSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Flat options, or grouped options with headings. */
  options: AppSelectOption[] | AppSelectGroup[];
  placeholder?: string;
  size?: "sm" | "default";
  disabled?: boolean;
  id?: string;
  name?: string;
  className?: string;
  contentClassName?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}

function isGrouped(options: AppSelectOption[] | AppSelectGroup[]): options is AppSelectGroup[] {
  return options.length > 0 && "options" in options[0];
}

/**
 * The app's dropdown. Use instead of a native <select> so menus match the rest of the UI.
 */
export function AppSelect({
  value,
  onValueChange,
  options,
  placeholder,
  size = "default",
  disabled,
  id,
  name,
  className,
  contentClassName,
  ...aria
}: AppSelectProps) {
  const flat = isGrouped(options) ? options.flatMap((g) => g.options) : options;
  const items = flat.map((o) => ({ value: o.value, label: o.label }));

  const renderOption = (o: AppSelectOption) => (
    <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
      {o.description ? (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{o.label}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{o.description}</span>
        </span>
      ) : (
        o.label
      )}
    </SelectItem>
  );

  return (
    <Select
      value={value}
      onValueChange={(v) => {
        if (typeof v === "string") onValueChange(v);
      }}
      items={items}
      disabled={disabled}
      name={name}
    >
      <SelectTrigger id={id} size={size} className={cn("w-full", className)} {...aria}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className={contentClassName}>
        {isGrouped(options)
          ? options.map((g) => (
              <SelectGroup key={g.label}>
                <SelectLabel className="px-2.5 pt-2 pb-1 text-[11px] font-semibold text-subtle-foreground">
                  {g.label}
                </SelectLabel>
                {g.options.map(renderOption)}
              </SelectGroup>
            ))
          : options.map(renderOption)}
      </SelectContent>
    </Select>
  );
}
