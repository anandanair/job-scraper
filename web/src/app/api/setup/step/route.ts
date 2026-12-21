import { NextResponse } from "next/server";
import { saveSetupStep } from "@/lib/setup/setupState";
import { SETUP_STEP_COUNT, clampSetupStep } from "@/lib/setup/setupSteps";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    const body = await req.json();
    const step = Number(body?.step);

    if (!step || step < 1 || step > SETUP_STEP_COUNT) {
      return NextResponse.json(
        { error: `Invalid step number (1-${SETUP_STEP_COUNT}).` },
        { status: 400 }
      );
    }

    await saveSetupStep(clampSetupStep(step));

    return NextResponse.json({ success: true, step });
  } catch (err: any) {
    console.error("Error saving setup step:", err);
    return NextResponse.json({ error: err.message || "Failed to save step." }, { status: 500 });
  }
}
