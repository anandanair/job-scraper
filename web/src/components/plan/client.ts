import type { PlanView } from "@/lib/plan/service";
import type { SearchPlan } from "@/lib/plan/types";

/** Calls a plan route and returns its JSON. Throws with the message to show. */
export async function planRequest<T>(path: string, method: "GET" | "POST" | "PUT" | "PATCH" = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/plan${path}`, {
      method,
      cache: "no-store",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error("Couldn't reach Shortlisted. Check that it's running and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || "Something went wrong. Try again.");
  return data as T;
}

export const loadPlanView = () => planRequest<PlanView>("");

export const errorText = (err: unknown): string => (err instanceof Error ? err.message : "Something went wrong. Try again.");

/** Two plans say the same thing. */
export const samePlan = (a: SearchPlan, b: SearchPlan): boolean => JSON.stringify(a) === JSON.stringify(b);
