/** The small "map" the AI returns: line numbers plus short copied fields. 0 means "none". */

export type MapSectionKind =
  | "summary"
  | "experience"
  | "education"
  | "projects"
  | "skills"
  | "certifications"
  | "languages"
  | "custom";

export type MapLayout = "entries" | "tags" | "text";

export interface MapEntry {
  /** First and last line of the entry's header (title/company/dates lines). */
  header_start: number;
  header_end: number;
  /** experience: job title · education: degree · projects: name · certifications: name · custom: title */
  title: string;
  /** experience: company · education: institution · projects: role · certifications: issuer · custom: subtitle */
  subtitle: string;
  location: string;
  dates: string;
  /** Lines with bullets/description (0 when none). */
  body_start: number;
  body_end: number;
}

export interface MapSection {
  kind: MapSectionKind;
  heading_line: number;
  /** Heading as written in the resume (used for custom sections and renamed headings). */
  heading: string;
  /** Only for custom sections. */
  layout: MapLayout;
  start: number;
  end: number;
  entries: MapEntry[];
}

export interface ResumeMap {
  name_line: number;
  headline_line: number;
  contact_lines: number[];
  sections: MapSection[];
}

export const MAP_SECTION_KINDS: readonly MapSectionKind[] = [
  "summary",
  "experience",
  "education",
  "projects",
  "skills",
  "certifications",
  "languages",
  "custom",
];
