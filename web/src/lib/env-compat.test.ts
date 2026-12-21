import { describe, expect, it } from "vitest";
import { appEnv, appEnvName, legacyAppEnvName } from "./env-compat";
import { renameLegacyEnvKeys } from "./setup/envWriter";
import { parseEnv } from "./env";
import { hasSetupCookie, LEGACY_SETUP_COOKIE, SETUP_COOKIE } from "./setup/setup-cookie";

describe("appEnv", () => {
  it("names the current and pre-rename variables", () => {
    expect(appEnvName("DATA_DIR")).toBe("SHORTLISTED_DATA_DIR");
    expect(legacyAppEnvName("DATA_DIR")).toBe("JOBTRACK_DATA_DIR");
  });

  it("prefers SHORTLISTED_* and falls back to JOBTRACK_*", () => {
    expect(appEnv("DB_MODE", { SHORTLISTED_DB_MODE: "local", JOBTRACK_DB_MODE: "supabase" })).toBe("local");
    expect(appEnv("DB_MODE", { JOBTRACK_DB_MODE: "supabase" })).toBe("supabase");
    expect(appEnv("DB_MODE", { SHORTLISTED_DB_MODE: "  ", JOBTRACK_DB_MODE: "supabase" })).toBe("supabase");
    expect(appEnv("DB_MODE", {})).toBeUndefined();
    expect(appEnv("DB_MODE", { JOBTRACK_DB_MODE: "" })).toBeUndefined();
  });
});

describe("renameLegacyEnvKeys", () => {
  it("returns null when there is nothing to rename", () => {
    expect(renameLegacyEnvKeys('SUPABASE_URL="https://x.supabase.co"\nSHORTLISTED_DB_MODE="local"\n')).toBeNull();
  });

  it("renames JOBTRACK_* keys and keeps everything else", () => {
    const next = renameLegacyEnvKeys(
      'SUPABASE_URL="https://x.supabase.co"\nJOBTRACK_DB_MODE="local"\nJOBTRACK_ALLOWED_HOSTS="a.example"\nMY_VAR=1\n',
    );
    expect(next).not.toBeNull();
    const parsed = parseEnv(next!);
    expect(parsed).toMatchObject({
      SUPABASE_URL: "https://x.supabase.co",
      SHORTLISTED_DB_MODE: "local",
      SHORTLISTED_ALLOWED_HOSTS: "a.example",
      MY_VAR: "1",
    });
    expect(Object.keys(parsed).some((k) => k.startsWith("JOBTRACK_"))).toBe(false);
  });

  it("keeps an existing SHORTLISTED_* value over the old one", () => {
    const parsed = parseEnv(renameLegacyEnvKeys('SHORTLISTED_DB_MODE="supabase"\nJOBTRACK_DB_MODE="local"\n')!);
    expect(parsed.SHORTLISTED_DB_MODE).toBe("supabase");
    expect(parsed.JOBTRACK_DB_MODE).toBeUndefined();
  });
});

describe("setup cookie", () => {
  const jar = (values: Record<string, string>) => ({
    get: (name: string) => (name in values ? { value: values[name] } : undefined),
  });

  it("accepts the new and the pre-rename cookie", () => {
    expect(hasSetupCookie(jar({ [SETUP_COOKIE]: "true" }))).toBe(true);
    expect(hasSetupCookie(jar({ [LEGACY_SETUP_COOKIE]: "true" }))).toBe(true);
    expect(hasSetupCookie(jar({ [SETUP_COOKIE]: "false" }))).toBe(false);
    expect(hasSetupCookie(jar({}))).toBe(false);
  });
});
