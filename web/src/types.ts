// Define basic types (you can refine these later based on your actual table structure)
export interface Job {
  job_id: string;
  company: string;
  job_title: string;
  level: string;
  location: string;
  description: string;
  status: string;
  is_active: boolean;
  application_date: string;
  resume_score?: number;
  notes?: string;
  scraped_at: string;
  last_checked: string;
  job_state: string;
  resume_score_stage: string;
  is_interested: boolean | null;
  customized_resume_id?: string | null;
  customized_resumes?: Resume | null;
  resume_link?: string | null;
  provider: string;
  follow_up_at?: string | null;
  next_event_at?: string | null;
  next_event_label?: string | null;
  status_history?: StatusHistoryEntry[] | null;
  cover_letters?: CoverLetter | { id: string; updated_at?: string } | null;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: string | null;
  workplace_type?: "remote" | "hybrid" | "onsite" | null;
  dream_score?: number | null;
  total_score?: number | null;
  score_breakdown?: ScoreBreakdown | null;
  application_url?: string | null;
  job_interview_prep?: JobInterviewPrep | null;
}

export interface ScoreBreakdown {
  hard_skills_score?: number;
  experience_score?: number;
  seniority_score?: number;
  culture_fit_score?: number;
  // Dream Hunter sub-scores (sum up to 100)
  dream_craft_score?: number;
  dream_workplace_score?: number;
  dream_seniority_score?: number;
  dream_culture_score?: number;
  culture_analysis?: string; // Transparent reasoning of how company intel and reviews affected scoring
  // Grounded Company Intelligence transparency
  company_intel?: {
    company_name?: string;
    domain?: string | null;
    ticker?: string | null;
    industry?: string | null;
    headquarters?: string | null;
    glassdoor_rating?: number | null;
    glassdoor_reviews_count?: number | null;
    summary?: string | null;
    source_snippets?: Array<{ title: string; snippet: string; link: string }>;
    risk_signals?: string[];
    pulse_summary?: string | null;
    is_cached?: boolean;
    retrieved_at?: string;
  };
  matched_skills: string[];
  skill_gaps: string[];
  key_strengths?: string[];
  red_flags?: string[];
  actionable_advice?: string;
}

export interface CompanyCommunityItem {
  id: string;
  source: "hackernews" | "reddit" | "news" | "github";
  title: string;
  url: string;
  snippet: string;
  published_at?: string | null;
  author?: string | null;
  subreddit?: string | null;
  points?: number | null;
  comments_count?: number | null;
  top_comment?: {
    author: string;
    text: string;
    score?: number | null;
    url?: string | null;
  } | null;
}

export interface CompanyGitHubActivity {
  org: string;
  org_url: string;
  top_repos: Array<{
    name: string;
    description?: string | null;
    stars: number;
    language?: string | null;
    url: string;
    pushed_at?: string | null;
  }>;
  recent_releases: Array<{
    repo: string;
    tag: string;
    name?: string | null;
    published_at?: string | null;
    url: string;
  }>;
}

export interface CompanyPulseData {
  news: CompanyCommunityItem[];
  hn_stories: CompanyCommunityItem[];
  reddit_threads: CompanyCommunityItem[];
  github_activity?: CompanyGitHubActivity | null;
  risk_signals: string[];
  entity_confidence?: "wikidata" | "job_url" | "web_only";
}

export interface HiringSnapshot {
  provider?: string | null;
  board_url?: string | null;
  total_open_roles: number;
  top_departments: Array<{ name: string; count: number }>;
  notable_roles: Array<{ title: string; location?: string | null; url?: string | null }>;
  fetched_at?: string | null;
}

export interface CompanyDossier {
  overview: string;
  recent_30d_events: string[];
  culture_pros: string[];
  culture_cons: string[];
  engineering_reality?: string | null;
  red_flags: string[];
  interview_angles: string[];
  outreach_hooks: string[];
  generated_at?: string;
}

export interface CompanyProfile {
  company_name: string;
  domain?: string | null;
  ticker?: string | null;
  industry?: string | null;
  size_band?: string | null;
  headquarters?: string | null;
  glassdoor_rating?: number | null;
  glassdoor_reviews_count?: number | null;
  culture_summary?: string | null;
  source_snippets?: Array<{ title: string; snippet: string; link: string }>;
  pulse_data?: CompanyPulseData | null;
  hiring_snapshot?: HiringSnapshot | null;
  dossier?: CompanyDossier | null;
  pulse_updated_at?: string | null;
  deep_updated_at?: string | null;
  created_at?: string;
  updated_at?: string;
  is_cached?: boolean;
  is_deep_cached?: boolean;
}

// Append-only record of a single status transition
export interface StatusHistoryEntry {
  from: string | null;
  to: string;
  at: string;
  note?: string;
}

// --- Resume Related Interfaces ---

export interface Education {
  degree: string;
  field_of_study: string | null;
  institution: string;
  start_year: string | null;
  end_year: string | null;
}

export interface Experience {
  job_title: string;
  company: string;
  location: string | null;
  start_date: string | null;
  end_date: string | null;
  technologies?: string[] | null;     // Tools & stack used in this role
  bullets?: string[];                 // Array of distinct achievement bullets
  description: string | null;        // Maintained for backward compatibility
  context_notes?: string | null;      // Internal AI-only notes (omitted from PDF)
}

export interface Project {
  name: string;
  role?: string | null;               // e.g. "Lead Developer", "Creator"
  url?: string | null;                // GitHub / Live demo URL (clickable in PDF)
  date?: string | null;               // e.g. "2024" or "Jan 2024 - Apr 2024"
  technologies: string[] | null;      // Array of technology tags
  bullets?: string[];                 // Array of distinct achievement bullets
  description: string | null;        // Maintained for backward compatibility
  context_notes?: string | null;      // Internal AI-only notes (omitted from PDF)
}

export interface Certification {
  name: string;
  issuer: string | null;
  year: string | null;
}

export interface Links {
  linkedin: string | null;
  github: string | null;
  portfolio: string | null;
}

// Updated Resume Interface
export interface Resume {
  id: string; // Assuming this is the primary key for the resume table
  name: string;
  email: string;
  created_at: string; // Keep this if it's the resume creation timestamp
  phone: string;
  location: string;
  summary: string;
  skills: string[];
  education: Education[];
  experience: Experience[];
  projects: Project[];
  certifications: Certification[];
  languages: string[];
  links: Links; // Changed to single object based on Python model
  parsed_at: string;
  last_updated?: string; // Optional field for last update timestamp
  resume_link?: string; // Optional field for resume link ur
  theme_config?: ResumeThemeConfig | null; // Optional snapshot of resume theme settings
}

// --- Multi-Stage Resume Tailoring Types ---
export interface RoleGuidance {
  company: string;
  job_title: string;
  key_achievements_to_highlight: string[];
  points_to_condense_or_omit: string[];
}

export interface CurationPlan {
  strategy_summary: string;
  target_role_pain_points: string[];
  selected_project_names: string[];
  selected_skills: string[];
  missing_skills_acknowledged: string[];
  experience_guidance: RoleGuidance[];
}

export interface DashboardStats {
  totalNewJobs: number;
  totalAppliedJobs: number;
  totalTopMatches: number;
  expiredJobsCount: number;
  pendingScoreJobsCount: number;
  scoredJobsCount: number;
  customResumeJobsCount: number;
  noCustomResumeJobsCount: number;
  scoredWithOriginalResumeCount: number;
  scoredWithCustomResumeCount: number;
  linkedInJobsCount: number;
  careersFutureJobsCount: number;
  remoteOkJobsCount: number;
  atsJobsCount: number;
  appliedTodayCount: number;
}

// --- Resume Style & Theme Interfaces ---

export type FontFamilyOption = "Helvetica" | "Times-Roman" | "Courier";
export type FontSizeScaleOption = "compact" | "normal" | "spacious";
export type LineSpacingOption = "tight" | "normal" | "relaxed";
export type HeaderAlignmentOption = "left" | "center";
export type HeaderStyleOption =
  | "stacked_left"
  | "stacked_center"
  | "split_twocol";
export type SkillsLayoutOption = "grid_3col" | "inline_wrap";
export type MarginsOption = "compact" | "normal" | "wide";
export type HeadingStyleOption =
  | "underline"
  | "left_bar"
  | "shaded_pill"
  | "borderless";
export type ResumeSectionKey =
  | "summary"
  | "skills"
  | "experience"
  | "education"
  | "projects"
  | "certifications"
  | "languages";

export interface ResumeThemeConfig {
  preset: string;
  typography: {
    fontFamily: FontFamilyOption;
    fontSizeScale: FontSizeScaleOption;
    lineSpacing: LineSpacingOption;
  };
  colors: {
    primary: string;
    secondary: string;
    text: string;
    light: string;
    divider: string;
  };
  layout: {
    headerAlignment: HeaderAlignmentOption;
    headerStyle?: HeaderStyleOption;
    professionalTitle?: string;
    showDividers: boolean;
    dividerThickness: number;
    skillsLayout: SkillsLayoutOption;
    margins: MarginsOption;
    headingStyle?: HeadingStyleOption;
    sectionOrder: ResumeSectionKey[];
    hiddenSections?: ResumeSectionKey[];
    customSectionTitles?: Partial<Record<ResumeSectionKey, string>>;
  };
}

export interface ResumeStyleSetting {
  id?: string;
  name: string;
  preset: string;
  is_active: boolean;
  theme_config: ResumeThemeConfig;
  created_at?: string;
  updated_at?: string;
}


// --- App Settings & Configuration Interfaces ---

export type LLMProvider =
  | "gemini"
  | "fireworks"
  | "openai"
  | "groq"
  | "anthropic";
export type LLMTier = "free" | "paid";
export type JobSearchMode = "get_hired_fast" | "dream_hunter";

export interface AppSettings {
  id?: string;
  job_search_mode?: JobSearchMode;
  llm_provider: LLMProvider;
  llm_model: string;
  llm_api_key?: string | null;
  llm_tier: LLMTier;
  linkedin_search_queries: string[];
  linkedin_location: string;
  linkedin_geo_id: string;
  linkedin_job_type?: string;
  linkedin_job_posting_date?: string;
  linkedin_f_wt?: string;
  careers_future_search_queries: string[];
  careers_future_search_categories?: string[];
  careers_future_search_employment_types?: string[];
  scraping_sources: string[];
  jobs_to_score_per_run: number;
  jobs_to_customize_per_run: number;
  max_jobs_per_search?: Record<string, number>;
  llm_max_rpm: number;
  llm_request_delay_seconds: number;
  llm_daily_request_budget: number;
  schedule_timezone?: string;
  schedule_hour?: number;
  schedule_minute?: number;
  last_scraped_at?: string | null;
  dream_job_profile?: DreamJobProfile | null;
  search_locations?: SearchLocation[] | null;
  application_profile?: CandidateApplicationProfile | null;
  setup_step?: number;
  setup_completed?: boolean;
  created_at?: string;
  updated_at?: string;
}

// --- Automation Runs & Telemetry Interfaces ---

export type AutomationRunStatus = "running" | "success" | "warning" | "failed" | "skipped" | "stopped";
export type AutomationWorkflowId = "scrape_jobs" | "score_jobs" | "customize_resumes" | "job_manager";

export interface AutomationRun {
  id: string;
  workflow_name: string;
  workflow_id: AutomationWorkflowId;
  status: AutomationRunStatus;
  trigger_type: "schedule" | "workflow_dispatch" | "local_cli" | "local_web";
  started_at: string;
  completed_at?: string | null;
  duration_seconds?: number | null;
  summary?: string | null;
  metrics: Record<string, any>;
  error_count: number;
  warning_count: number;
  error_message?: string | null;
  errors_list: string[];
  log_output?: string | null;
  github_run_id?: string | null;
  github_run_number?: string | null;
  github_run_url?: string | null;
  created_at: string;
}

// --- Cover Letter Interfaces ---

export type CoverLetterTone =
  | "confident_professional"
  | "executive"
  | "technical"
  | "short_note";

export interface CoverLetter {
  id: string;
  job_id: string;
  content: string;
  tone: CoverLetterTone;
  created_at: string;
  updated_at: string;
}

// --- Dream Job Profile & Multi-Region Interfaces ---

export interface SearchLocation {
  id: string;
  name: string;
  country: string;
  geoId?: string | number;
  enabled: boolean;
}

export interface DreamJobProfile {
  target_titles: string[];
  target_seniorities: string[]; // "junior" | "mid" | "senior" | "lead" | "manager"
  workplace_models: string[]; // "remote" | "hybrid" | "onsite"
  relocation_preference?: string[];
  salary_floor_min?: number | null;
  salary_floor_currency?: string;
  salary_floor_period?: "month" | "year";
  favorite_tech_stack: string[];
  dealbreaker_tech_stack: string[];
  company_stages?: string[]; // "startup" | "scaleup" | "enterprise"
  culture_priorities?: string[]; // "wlb" | "ai_rd" | "autonomy" | "equity" | "mentorship"
  blacklisted_companies?: string[];
  target_ats_companies?: string[]; // Greenhouse/Lever/Ashby slugs e.g. ["grab", "stripe", "carousell"]
}

// --- On-Demand Outreach & Networking Interfaces ---

export interface OutreachVariants {
  linkedin_connection_note: string; // Under 300 characters
  cold_inmail: string; // ~150 words
  referral_request: string; // Warm referral message
}

// --- On-Demand Interview Preparation Interfaces ---

export interface BehavioralStarAnswer {
  question: string;
  situation: string;
  task: string;
  action: string;
  result: string;
}

export interface TechnicalQuestionItem {
  question: string;
  topic: string;
  answer_guide: string;
}

export interface JobInterviewPrep {
  id: string;
  job_id: string;
  technical_questions: TechnicalQuestionItem[];
  behavioral_star: BehavioralStarAnswer[];
  reverse_questions: string[];
  company_brief?: string | null;
  created_at: string;
  updated_at: string;
}

// --- Human-Approved Auto Apply Interfaces ---

export interface WorkAuthorizationRule {
  country: string;
  authorized: boolean;
  requires_sponsorship: boolean;
}

export type SalaryDisclosurePolicy =
  | "ask_every_time"
  | "use_saved_expectation"
  | "prefer_not_to_disclose";

export type EeoDisclosurePolicy = "decline_all" | "ask_every_time";

export interface CandidateApplicationProfile {
  work_authorizations: WorkAuthorizationRule[];
  notice_period?: string | null;
  earliest_start_date?: string | null;
  willing_to_relocate?: boolean | null;
  salary_disclosure_policy: SalaryDisclosurePolicy;
  expected_salary_text?: string | null;
  eeo_policy: EeoDisclosurePolicy;
  default_referral_source?: string | null;
  linkedin_easy_apply_daily_warn_limit?: number;
  follow_company_on_linkedin?: boolean;
}

export interface AnswerBankEntry {
  id: string;
  question_fingerprint: string;
  prompt_text: string;
  country_code: string;
  answer_value: string;
  answer_type: "text" | "select" | "radio" | "checkbox" | "number" | "textarea";
  is_sensitive: boolean;
  confirmed_by_user: boolean;
  use_count: number;
  created_at: string;
  updated_at: string;
}

export type AtsProviderId =
  | "greenhouse"
  | "lever"
  | "ashby"
  | "linkedin_easy_apply"
  | "careers_future_external"
  | "unsupported_singpass"
  | "workday"
  | "generic";

export type ApplicationSessionState =
  | "not_started"
  | "preparing"
  | "in_progress"
  | "waiting_for_user_input"
  | "ready_for_review"
  | "approved_to_fill"
  | "awaiting_final_approval"
  | "submitted"
  | "submission_verification_required"
  | "failed"
  | "cancelled";

export type ApplicationBlockerType =
  | "login"
  | "mfa"
  | "captcha"
  | "email_verification_code"
  | "ai_discouraged"
  | "unsupported_portal"
  | "missing_required_input"
  | "session_expired"
  | "tab_drift"
  | "closed_posting";

export type FieldTier = 1 | 2 | 3 | 4 | 5;

export type FieldProvenanceSource =
  | "base_resume"
  | "answer_bank"
  | "ai_draft"
  | "user_rule"
  | "user_input";

export type FormControlType =
  | "text"
  | "email"
  | "tel"
  | "url"
  | "number"
  | "textarea"
  | "select"
  | "combobox"
  | "radio"
  | "checkbox"
  | "file"
  | "date";

export interface NormalizedFormField {
  fieldId: string;
  stepIndex: number;
  label: string;
  controlType: FormControlType;
  required: boolean;
  options?: string[];
  maxLength?: number | null;
  tier: FieldTier;
  value: string;
  provenance: FieldProvenanceSource;
  provenanceDetail?: string | null;
  confidence?: number;
  warnings: string[];
  userConfirmed: boolean;
  verifiedLanded: boolean;
  aiSuppressedReason?: string | null;
  saveToAnswerBank?: boolean;
  isSensitive?: boolean;
  selectorHint?: string;
}

export interface SubmissionEvidence {
  confirmedAt?: string;
  confirmationText?: string | null;
  finalUrl?: string | null;
  method: "ats_dom_confirmation" | "url_transition" | "user_confirmed";
}

export interface TabBinding {
  browserName: string;
  browserPath?: string | null;
  profileDir: string;
  targetUrl: string;
  expectedHost: string;
  pageUrl?: string | null;
  boundAt: string;
}

export interface ApplicationSession {
  id: string;
  job_id: string;
  customized_resume_id?: string | null;
  cover_letter_id?: string | null;
  ats_provider: AtsProviderId;
  target_apply_url: string;
  state: ApplicationSessionState;
  blocker_type?: ApplicationBlockerType | null;
  blocker_message?: string | null;
  current_step_index: number;
  current_step_label?: string | null;
  form_schema: NormalizedFormField[];
  field_drafts: NormalizedFormField[];
  submission_evidence?: SubmissionEvidence | null;
  tab_binding?: TabBinding | null;
  worker_pid?: number | null;
  error_message?: string | null;
  started_at: string;
  updated_at: string;
  completed_at?: string | null;
}
