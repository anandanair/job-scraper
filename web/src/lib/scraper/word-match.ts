/** Whether `needle` is in `haystack` as whole words, so "ai" doesn't match "maintenance". */
export function hasWordBoundaryMatch(haystack: string, needle: string): boolean {
  const trimmed = needle.trim().toLowerCase();
  if (!trimmed) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Handle tokens containing non-word symbols like C++, C#, .NET cleanly
  const prefix = /^[a-z0-9]/i.test(trimmed) ? "(?<![a-z0-9])" : "";
  const suffix = /[a-z0-9]$/i.test(trimmed) ? "(?![a-z0-9])" : "";
  return new RegExp(`${prefix}${escaped}${suffix}`, "i").test(haystack);
}
