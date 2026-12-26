import SetupWizard from "@/components/setup/SetupWizard";
import { redactAppSettings } from "@/lib/security/settings-secrets";
import { getDatabaseStatus } from "@/lib/setup/databaseStatus";
import { getDbMode, isLocalDbSupported } from "@/lib/db/mode";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppSettings } from "@/types";
import { isPhoneRequest } from "@/lib/phone-access/secret";
import { getSetupState } from "@/lib/setup/setupState";
import { SetupStep, resolvePendingSetupStep } from "@/lib/setup/setupSteps";

export const dynamic = "force-dynamic";

async function getInitialSetupStatus(): Promise<{
  initialStep: SetupStep;
  supabaseConnected: boolean;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  initialMissingTables?: string[];
  hasAiKey: boolean;
  aiApiKey?: string;
  savedModel?: string;
  savedProvider?: string;
  savedBaseUrl?: string | null;
  savedTier?: "free" | "paid";
  savedSettings?: AppSettings | null;
  isComplete: boolean;
}> {
  const setupState = await getSetupState();

  if (setupState.isCompleted) {
    return {
      initialStep: 4,
      supabaseConnected: true,
      supabaseUrl: "",
      supabaseServiceRoleKey: "",
      hasAiKey: true,
      isComplete: true,
    };
  }

  const db = await getDatabaseStatus();
  const url = db.supabaseUrl;
  const serviceKey = db.serviceKey;

  if (!db.mode || !db.client) {
    return {
      initialStep: 1,
      supabaseConnected: false,
      supabaseUrl: "",
      supabaseServiceRoleKey: "",
      hasAiKey: false,
      isComplete: false,
    };
  }

  try {
    const supabase = db.client;
    const missingTables = db.missingTables;
    const allCoreTablesExist = db.connected;

    if (allCoreTablesExist) {
      // Database connected and verified! Step 1 is done
      const { data: settings } = await supabase
        .from("app_settings")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(1)
        .single();

      // Pre-fill existing API key from app_settings or fallback to legacy process.env for convenience
      const legacyAiKey =
        process.env.GEMINI_API_KEY ||
        process.env.LLM_API_KEY ||
        process.env.OPENAI_API_KEY ||
        process.env.ANTHROPIC_API_KEY ||
        "";

      // Never send the saved key to the browser; only pre-fill a legacy env key (migration aid).
      const effectiveAiKey = settings?.llm_api_key ? "" : legacyAiKey;
      const hasAiKey = Boolean(settings?.llm_api_key && settings.llm_api_key.trim().length > 0);
      const savedModel = settings?.llm_model || "gemini-3.8-flash";
      const savedProvider = settings?.llm_provider || "gemini";
      const savedBaseUrl = settings?.llm_base_url || null;
      const savedTier = (settings?.llm_tier as "free" | "paid") || "free";

      if (!hasAiKey) {
        return {
          initialStep: 2,
          supabaseConnected: true,
          supabaseUrl: url,
          supabaseServiceRoleKey: serviceKey,
          hasAiKey: false,
          aiApiKey: effectiveAiKey,
          savedModel,
          savedProvider,
          savedBaseUrl,
          savedTier,
          savedSettings: redactAppSettings((settings as AppSettings) || null),
          isComplete: false,
        };
      }

      const { data: resume } = await supabase.from("base_resume").select("id").limit(1).single();
      const hasResume = Boolean(resume?.id);
      const resolvedStep = resolvePendingSetupStep({ databaseReady: true, hasAiKey: true, hasResume });

      return {
        initialStep: resolvedStep,
        supabaseConnected: true,
        supabaseUrl: url,
        supabaseServiceRoleKey: serviceKey,
        hasAiKey: true,
        aiApiKey: effectiveAiKey,
        savedModel,
        savedProvider,
        savedBaseUrl,
        savedTier,
        savedSettings: redactAppSettings((settings as AppSettings) || null),
        isComplete: false,
      };
    } else {
      // Core tables missing: stay on Step 1 to allow running schema migration
      return {
        initialStep: 1,
        supabaseConnected: false,
        supabaseUrl: url,
        supabaseServiceRoleKey: serviceKey,
        initialMissingTables: missingTables,
        hasAiKey: false,
        savedSettings: null,
        isComplete: false,
      };
    }
  } catch (err) {
    console.warn("Failed to check the database in SetupPage:", err);
  }

  return {
    initialStep: 1,
    supabaseConnected: false,
    supabaseUrl: url,
    supabaseServiceRoleKey: serviceKey,
    hasAiKey: false,
    savedSettings: null,
    isComplete: false,
  };
}

interface SetupPageProps {
  searchParams?: Promise<{ force?: string }>;
}

export default async function SetupPage({ searchParams }: SetupPageProps) {
  const params = searchParams ? await searchParams : {};
  const isForced = params?.force === "true";
  const status = await getInitialSetupStatus();

  if (status.isComplete && !isForced) {
    redirect("/");
  }

  // Setup needs keys and files, which a phone may not change.
  if (isPhoneRequest(await headers())) {
    return (
      <div className="mx-auto flex h-full max-w-sm flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-bold text-foreground text-balance">Finish setting up on your computer</h1>
        <p className="text-base text-muted-foreground text-pretty">
          Setup isn&apos;t done yet, and it can&apos;t be done on a phone. Open Shortlisted on your computer, finish the steps there, then come back.
        </p>
        <Link href="/" prefetch={false} className="inline-flex h-12 items-center rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground">
          Try again
        </Link>
      </div>
    );
  }

  return (
    <SetupWizard
      initialStep={status.initialStep}
      initialSupabaseConnected={status.supabaseConnected}
      initialSupabaseUrl={status.supabaseUrl}
      initialSupabaseServiceRoleKey={status.supabaseServiceRoleKey}
      initialMissingTables={status.initialMissingTables}
      initialAiConnected={status.hasAiKey}
      initialAiApiKey={status.aiApiKey}
      initialAiModel={status.savedModel}
      initialAiProvider={status.savedProvider}
      initialAiBaseUrl={status.savedBaseUrl}
      initialAiTier={status.savedTier}
      initialSettings={status.savedSettings}
      initialDbMode={getDbMode()}
      localDbSupported={isLocalDbSupported()}
    />
  );
}
