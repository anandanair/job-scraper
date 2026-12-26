import { NextResponse } from "next/server";
import { loadSorter, SorterError, type SorterErrorKind } from "@/lib/sorter";
import { getAppSettings } from "@/lib/supabase/queries";

const MESSAGES: Record<SorterErrorKind, string> = {
  minute_limit: "The key works, but it was used too much in the last minute. Try again in a minute.",
  daily_limit: "The key works, but its free requests for today are used up.",
  bad_key: "There is no working key. Check that you copied all of it.",
  blocked_text: "The AI refused the test question. Try again.",
  unavailable: "The AI can't be reached right now. Try again in a few minutes.",
  bad_answer: "The AI answered in a way the app can't read.",
};

// Made up: nothing about the user is sent.
const PERSON = "PERSON\nPast job titles, newest first: Baker\n\nWORK THEY WANT\n- Baking (main goal): Baker, Pastry Chef";

/** Asks the sorter one harmless question. Blank fields use what is saved. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { provider?: unknown; apiKey?: unknown } | null;
    const provider = body?.provider;
    if (provider !== undefined && provider !== null && provider !== "google" && provider !== "main") {
      return NextResponse.json({ success: false, error: "Unknown choice for the fast sorter." }, { status: 400 });
    }
    const typedKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
    const saved = await getAppSettings();
    const sorter = loadSorter(
      {
        ...saved,
        ...(provider !== undefined ? { sorter_provider: provider } : {}),
        ...(typedKey ? { sorter_api_key: typedKey } : {}),
      },
      { tryAgain: false }
    );

    const startTime = Date.now();
    const result = await sorter.sortTitles(PERSON, [{ id: "test", title: "Pastry Chef", company: null }]);
    const problem = result.stopped ?? result.failed.get("test");
    if (problem) throw problem;
    return NextResponse.json({ success: true, sorter: sorter.id, latencyMs: Date.now() - startTime });
  } catch (err: unknown) {
    const kind = err instanceof SorterError ? err.kind : "unavailable";
    console.error("Test sorter error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ success: false, kind, error: MESSAGES[kind] });
  }
}
