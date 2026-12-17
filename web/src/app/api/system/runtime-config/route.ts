import { NextResponse } from "next/server";
import { readEnvFiles } from "@/lib/env";
import { getPackagedMode } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function GET() {
  const diskEnv = readEnvFiles();
  return NextResponse.json({
    supabaseUrl:
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      diskEnv.NEXT_PUBLIC_SUPABASE_URL ||
      "",
    supabaseAnonKey:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      diskEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "",
    packagedMode: getPackagedMode(),
  });
}
