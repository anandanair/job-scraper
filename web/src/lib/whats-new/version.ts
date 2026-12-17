/**
 * Compares two "x.y.z" versions (leading "v" and prerelease suffixes ignored).
 * Safe for client components, unlike lib/system/releases (Node only).
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const parse = (raw: string) => {
    const parts = raw.trim().replace(/^v/i, "").split("-")[0].split(".");
    return [0, 1, 2].map((i) => parseInt(parts[i] ?? "0", 10) || 0);
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  }
  return 0;
}
