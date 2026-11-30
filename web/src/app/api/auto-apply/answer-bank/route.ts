import { NextRequest, NextResponse } from "next/server";
import {
  deleteAnswerBankEntry,
  getCandidateAnswerBank,
  upsertAnswerBankEntry,
} from "@/lib/supabase/queries";
import { fingerprintPrompt, isSensitiveQuestion } from "@/lib/auto-apply/classifier";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const entries = await getCandidateAnswerBank();
    return NextResponse.json({ entries });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to load answer bank", details: err.message },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const promptText = String(body.prompt_text || "").trim();
    const answerValue = String(body.answer_value ?? "").trim();
    const countryCode = String(body.country_code || "").trim();
    const answerType = body.answer_type || "text";

    if (!promptText || !answerValue) {
      return NextResponse.json(
        { error: "Both prompt_text and answer_value are required." },
        { status: 400 }
      );
    }

    const entry = await upsertAnswerBankEntry({
      question_fingerprint: fingerprintPrompt(promptText),
      prompt_text: promptText,
      country_code: countryCode,
      answer_value: answerValue,
      answer_type: answerType,
      is_sensitive:
        typeof body.is_sensitive === "boolean"
          ? body.is_sensitive
          : isSensitiveQuestion(promptText),
    });

    return NextResponse.json({ entry }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to save answer bank entry", details: err.message },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    let id = searchParams.get("id") || "";
    if (!id) {
      const body = await request.json().catch(() => ({}));
      id = String(body?.id || "");
    }
    if (!id) {
      return NextResponse.json({ error: "Answer entry id is required." }, { status: 400 });
    }
    await deleteAnswerBankEntry(id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to delete answer bank entry", details: err.message },
      { status: 500 }
    );
  }
}
