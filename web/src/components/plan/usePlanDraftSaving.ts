"use client";

import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import type { SearchPlan } from "@/lib/plan/types";
import { errorText, planRequest, samePlan } from "./client";

const WAIT_MS = 800;

/**
 * Keeps edits to a plan that isn't approved yet, shortly after each change, so closing the page
 * loses nothing. Returns `settle`, which stops the wait and lets a save under way finish; call it
 * before approving or drafting so an older copy can't land afterwards.
 */
export function usePlanDraftSaving(plan: SearchPlan, savedPlan: SearchPlan, enabled: boolean): () => Promise<void> {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const last = useRef(savedPlan);

  useEffect(() => {
    last.current = savedPlan;
  }, [savedPlan]);

  useEffect(() => {
    if (!enabled || samePlan(plan, last.current)) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      saving.current = saving.current
        .then(() => planRequest("", "PUT", { plan }))
        .then(() => {
          last.current = plan;
        })
        .catch((err) => {
          toast.error("Couldn't save your latest edits", { id: "plan-draft", description: errorText(err) });
        });
    }, WAIT_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [plan, enabled]);

  return useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    await saving.current;
  }, []);
}
