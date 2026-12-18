/**
 * Prepares resume lines for the AI (no AI here):
 * 1. masks contact details (email, phone, links, street address) with tokens kept in a local vault;
 * 2. builds a short numbered view ("L12 # EXPERIENCE") so the AI can label lines cheaply.
 * Full, unmasked lines never leave this computer.
 */
import type { PdfLine } from "./pdfLines";

export type MaskKind = "EMAIL" | "PHONE" | "LINK" | "ADDRESS";

export interface MaskVault {
  /** token -> original value, e.g. "[EMAIL_1]" -> "me@x.com" */
  values: Map<string, string>;
  kinds: Map<string, MaskKind>;
}

export interface PreparedLine {
  /** 1-based number shown to the AI. */
  n: number;
  page: number;
  /** Original text (unmasked). */
  text: string;
  /** Text with contact details replaced by tokens. */
  masked: string;
  fontSize: number;
  links: string[];
  isHeadingHint: boolean;
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const URL_WITH_SCHEME = /\bhttps?:\/\/[^\s|,;)]+/gi;
const BARE_URL =
  /\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|io|dev|me|org|net|app|ai|co|in|sg|uk|xyz|tech|site|page)(?:\/[^\s|,;)]*)?/gi;
const PHONE_CANDIDATE = /\+?\(?\d[\d\s().-]{5,}\d/g;
const ADDRESS =
  /\b(?:blk|block|unit|#\d)?\s*\d{1,5}[A-Za-z]?\s+[A-Za-z0-9.' -]{2,40}?\s(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|way|court|ct|place|pl|crescent|cres|jalan)\b\.?[^,|\n]*/gi;

function isYearOnly(candidate: string): boolean {
  const groups = candidate.match(/\d+/g) || [];
  return groups.length > 0 && groups.every((g) => g.length === 4 && Number(g) >= 1950 && Number(g) <= 2099);
}

function looksLikePhone(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return false;
  if (isYearOnly(candidate)) return false;
  // Date-ish like 01.2020 or 2020.01 is not a phone.
  if (/^\d{1,2}[./]\d{4}$|^\d{4}[./]\d{1,2}$/.test(candidate.trim())) return false;
  return true;
}

export function createVault(): MaskVault {
  return { values: new Map(), kinds: new Map() };
}

function tokenFor(vault: MaskVault, kind: MaskKind, value: string): string {
  for (const [token, v] of vault.values) {
    if (v === value && vault.kinds.get(token) === kind) return token;
  }
  const count = Array.from(vault.kinds.values()).filter((k) => k === kind).length + 1;
  const token = `[${kind}_${count}]`;
  vault.values.set(token, value);
  vault.kinds.set(token, kind);
  return token;
}

/** Replaces contact details in one string with vault tokens. */
export function maskText(text: string, vault: MaskVault): string {
  let out = text;
  out = out.replace(EMAIL, (m) => tokenFor(vault, "EMAIL", m));
  out = out.replace(URL_WITH_SCHEME, (m) => tokenFor(vault, "LINK", m.replace(/[.]+$/, "")));
  out = out.replace(BARE_URL, (m) => {
    if (/^\[/.test(m)) return m;
    // Skip plain words like "Node.js"-style tech names: require a slash or www/known profile host.
    if (!/[/]|^www\.|linkedin|github|gitlab|behance|dribbble|medium|portfolio/i.test(m)) return m;
    return tokenFor(vault, "LINK", m.replace(/[.]+$/, ""));
  });
  out = out.replace(PHONE_CANDIDATE, (m) => {
    const trimmed = m.trim();
    return looksLikePhone(trimmed) ? m.replace(trimmed, tokenFor(vault, "PHONE", trimmed)) : m;
  });
  out = out.replace(ADDRESS, (m) => {
    const trimmed = m.trim();
    if (!trimmed || /\[[A-Z]+_\d+\]/.test(trimmed)) return m;
    return m.replace(trimmed, tokenFor(vault, "ADDRESS", trimmed));
  });
  return out;
}

/** Puts the original values back. */
export function unmaskText(text: string, vault: MaskVault): string {
  return text.replace(/\[(?:EMAIL|PHONE|LINK|ADDRESS)_\d+\]/g, (token) => vault.values.get(token) ?? token);
}

/** All values of one kind in first-seen order. */
export function vaultValues(vault: MaskVault, kind: MaskKind): string[] {
  return Array.from(vault.values.entries())
    .filter(([token]) => vault.kinds.get(token) === kind)
    .map(([, v]) => v);
}

const MAX_VIEW_CHARS = 70;

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function prepareLines(lines: PdfLine[]): { lines: PreparedLine[]; vault: MaskVault } {
  const vault = createVault();
  const bodySize = median(lines.map((l) => l.fontSize));
  const prepared = lines.map((line, idx) => {
    const masked = maskText(line.text, vault);
    for (const url of line.links) tokenFor(vault, "LINK", url);
    const letters = line.text.replace(/[^A-Za-z]/g, "");
    const allCaps = letters.length >= 3 && letters === letters.toUpperCase();
    const short = line.text.length <= 50 && line.text.split(/\s+/).length <= 6;
    const bigger = bodySize > 0 && line.fontSize >= bodySize * 1.15;
    const startsWithBullet = /^[•·▪◦‣●■➢➤►*-]/.test(line.text);
    return {
      n: idx + 1,
      page: line.page,
      text: line.text,
      masked,
      fontSize: line.fontSize,
      links: line.links,
      isHeadingHint: short && !startsWithBullet && (allCaps || bigger),
    };
  });
  return { lines: prepared, vault };
}

/** Compact numbered view sent to the AI (masked, each line shortened). */
export function buildAiView(lines: PreparedLine[]): string {
  return lines
    .map((l) => {
      const text = l.masked.length > MAX_VIEW_CHARS ? `${l.masked.slice(0, MAX_VIEW_CHARS).trimEnd()}…` : l.masked;
      return `L${l.n} ${l.isHeadingHint ? "# " : ""}${text}`;
    })
    .join("\n");
}
