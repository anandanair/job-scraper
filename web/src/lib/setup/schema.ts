import fs from "fs";
import path from "path";
import { currentDir, getRuntimeRoot } from "@/lib/paths";

/**
 * Loads the complete database schema initialization script.
 */
export function getFullInitSql(): string {
  const runtimeRoot = getRuntimeRoot();
  const candidates = [
    path.resolve(runtimeRoot, "supabase_setup", "init.sql"),
    path.resolve(currentDir(), "supabase_setup", "init.sql"),
    path.resolve(currentDir(), "..", "supabase_setup", "init.sql"),
    path.resolve(currentDir(), "web", "..", "supabase_setup", "init.sql"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ candidate)) {
      return fs.readFileSync(/*turbopackIgnore: true*/ candidate, "utf-8");
    }
  }

  throw new Error("Could not locate supabase_setup/init.sql");
}
