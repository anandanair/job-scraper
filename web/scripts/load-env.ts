import fs from "fs";
import dotenv from "dotenv";
import { getEnvFilePaths } from "../src/lib/env";
import { migrateLegacyEnvIfNeeded } from "../src/lib/paths";

/**
 * Loads environment variables from OS App Data (when packaged) or the local
 * monorepo (.env.local / .env) before Supabase clients initialize.
 */
export function loadScriptEnv(): void {
  try {
    migrateLegacyEnvIfNeeded();
  } catch {
    // Non-fatal
  }
  const { webEnvPath, rootEnvPath } = getEnvFilePaths();
  if (fs.existsSync(webEnvPath)) dotenv.config({ path: webEnvPath });
  if (fs.existsSync(rootEnvPath)) dotenv.config({ path: rootEnvPath });
}

loadScriptEnv();
