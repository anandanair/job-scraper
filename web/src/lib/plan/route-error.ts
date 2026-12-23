import { NextResponse } from "next/server";
import { PlanError } from "./service";

/** A plan route's error answer: the message for the user, or a general one for anything unexpected. */
export function planErrorResponse(err: unknown, fallback: string): NextResponse {
  if (err instanceof PlanError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error(`[Plan] ${fallback}`, err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

/** The request's JSON object, or an empty one. */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? body : {};
}
