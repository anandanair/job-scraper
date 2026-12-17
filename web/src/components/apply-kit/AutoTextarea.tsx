"use client";

import React, { useLayoutEffect, useRef } from "react";

type AutoTextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  /** Height cap in px before the box starts scrolling. */
  maxHeight?: number;
};

/** Textarea that grows with its content (up to maxHeight), so short text never leaves empty space. */
export function AutoTextarea({ maxHeight = 480, value, className = "", style, ...props }: AutoTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, maxHeight)}px`;
    el.style.overflowY = el.scrollHeight + 2 > maxHeight ? "auto" : "hidden";
  }, [value, maxHeight]);

  return (
    <textarea
      ref={ref}
      value={value}
      rows={1}
      className={`resize-none ${className}`}
      style={style}
      {...props}
    />
  );
}
