"use client";

import { useState } from "react";
import { aiScreen } from "@/lib/setup/setupSteps";
import { hasOwnSorterKey } from "@/lib/sorter/choice";
import type { AppSettings } from "@/types";
import { Step2Google } from "./Step2Google";
import { Step2MainAi, type MainAiConfig } from "./Step2MainAi";

/** The AI step has two screens: the free Google key for sorting jobs, then the main AI. */
export function Step2AiEngine({
  settings,
  aiConnected,
  config,
  onBack,
  onSettings,
  onNextStep,
  onSuccess,
}: {
  /** As saved, with the keys hidden. */
  settings: AppSettings | null;
  aiConnected: boolean;
  config: MainAiConfig;
  onBack: () => void;
  onSettings: (saved: AppSettings) => void;
  onNextStep: () => void;
  onSuccess: (config: MainAiConfig) => void;
}) {
  const [screen, setScreen] = useState(() => aiScreen(aiConnected, settings));
  const googleConnected = Boolean(settings && hasOwnSorterKey(settings));

  if (screen === "google") {
    return (
      <Step2Google
        connected={googleConnected}
        onBack={onBack}
        onNext={(saved) => {
          if (saved) onSettings(saved);
          setScreen("main");
        }}
      />
    );
  }
  return (
    <Step2MainAi
      aiConnected={aiConnected}
      googleConnected={googleConnected && settings?.sorter_provider !== "main"}
      config={config}
      onBack={() => setScreen("google")}
      onNextStep={onNextStep}
      onSuccess={onSuccess}
    />
  );
}
