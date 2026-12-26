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
  /** Interview/contact steps for an application (see lib/applied-status.ts) */
  application_steps?: ApplicationStep[] | null;
  /** How a closed application ended (reason chips, note, furthest step reached) */
  application_outcome?: ApplicationOutcome | null;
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
  score_attempts?: number;
  last_score_error?: string | null;
  snoozed_until?: string | null;
  last_surfaced_at?: string | null;
  /** Optional reason given when passing on the job (see lib/sightings/codes.ts PASS_REASONS). */
  pass_reason?: string | null;
  /** Why the job is only a maybe (job_state "maybe"), in plain words. */
  maybe_reason?: string | null;
  /** When the user moved the job from Maybe to the list. */
  moved_to_list_at?: string | null;
  /** When the user put the job in Maybe. Empty when a visit put it there. */
  maybe_since?: string | null;
  /** Set when a filter skipped the job and a check found it was a good match. */
  rescued_by?: "spot_check" | "manual_check" | null;
}

/** One of the user's limits, checked against a job posting. */
export interface JobLimitCheck {
  limit: string;
  /** broken: the quote is really in the posting. unclear: only a hint, so no score changes. */
  status: "broken" | "unclear";
  quote: string | null;
  /** What the sorter said, once the main AI has read the post too. The score follows the sorter. */
  sorter?: "broken" | "unclear" | "fine";
}

/** One thing the user would like, checked against a job posting. */
export interface JobLikeCheck {
  like: string;
  weight: "important" | "nice";
  /** yes and no always have a quote. unknown: nothing was said about it. */
  status: "yes" | "no" | "unknown";
  quote: string | null;
  /** The quote is from the company research, not the posting. */
  source?: "company";
}

export interface ScoreBreakdown {
  /** Set when the score comes from the sorter's answers. The main AI only adds the explanation. */
  scored_by?: "sorter";
  /** When the main AI's explanation was added (skills, gaps, tips and the lines from the post). */
  explained_at?: string;
  hard_skills_score?: number;
  experience_score?: number;
  seniority_score?: number;
  culture_fit_score?: number;
  // "Is it what you want": the job against the search plan (sum up to 100)
  want_direction_score?: number;
  want_level_score?: number;
  want_setup_score?: number;
  want_likes_score?: number;
  want_company_score?: number;
  want_summary?: string;
  /** The plan direction the job fits (null when none). The name is kept in case the plan changes. */
  direction?: string | null;
  direction_name?: string | null;
  direction_priority?: "main" | "fine" | null;
  /** Limits of the plan this job breaks or may break. Present on every job scored with a plan. */
  limits?: JobLimitCheck[];
  /** Each like of the plan, in the plan's order. */
  likes?: JobLikeCheck[];
  plan_version?: number | null;
  // Sub-scores of jobs scored in the old dream mode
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

export type ApplicationStepType =
  | "recruiter_call"
  | "hiring_manager"
  | "technical"
  | "take_home"
  | "panel"
  | "final_round"
  | "reference_check"
  | "offer_call"
  | "follow_up"
  | "other";

export type StepFeeling = "good" | "unsure" | "bad";

export interface StepContact {
  name?: string;
  email?: string;
  url?: string;
}

/** One thing that happened (or is planned) in an application's journey. */
export interface ApplicationStep {
  id: string;
  type: ApplicationStepType;
  /** When it happens / happened (ISO). Future + not done = upcoming. */
  at: string;
  /** True once it has happened (or the user confirmed how it went). */
  done: boolean;
  feeling?: StepFeeling | null;
  note?: string | null;
  contact?: StepContact | null;
  created_at: string;
}

export interface ApplicationOutcome {
  reasons?: string[];
  note?: string | null;
  /** Furthest step type reached before closing (for "Rejected after Technical round"). */
  reached_step?: ApplicationStepType | null;
  closed_at?: string;
}

// --- Resume Related Interfaces ---

export interface Education {
  degree: string;
  field_of_study: string | null;
  institution: string;
  start_year: string | null;
  end_year: string | null;
  hidden?: boolean;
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
  hidden?: boolean;                   // Omit from rendered PDF & AI text without deleting
  pinned?: boolean;                   // Priority item on Master Resume guaranteed in tailored variants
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
  hidden?: boolean;                   // Omit from rendered PDF & AI text without deleting
  pinned?: boolean;                   // Priority item on Master Resume guaranteed in tailored variants
}

export interface Certification {
  name: string;
  issuer: string | null;
  year: string | null;
  hidden?: boolean;
  pinned?: boolean;
}

export interface ResumeLinkItem {
  id?: string;
  label: string;
  url: string;
}

export interface LegacyLinks {
  linkedin?: string | null;
  github?: string | null;
  portfolio?: string | null;
  [key: string]: string | null | undefined;
}

export type Links = ResumeLinkItem[] | LegacyLinks;

export type CustomSectionLayout = "entries" | "tags" | "text";

export interface CustomSectionEntry {
  title: string;
  subtitle?: string | null;       // Organization, journal, event, issuer
  location?: string | null;
  date?: string | null;
  url?: string | null;            // Clickable link in PDF
  bullets?: string[];
  description?: string | null;
  context_notes?: string | null;  // Internal AI-only notes (omitted from PDF)
  hidden?: boolean;
}

export interface CustomSection {
  id: string;
  title: string;
  layout: CustomSectionLayout;
  always_include: boolean;        // Default: true; false = include in tailored resumes only if relevant
  entries?: CustomSectionEntry[];
  items?: string[];
  content?: string;
}

export type TailoringTargetLength = "1_page" | "2_page" | "auto";
export type TailoringFocusTone =
  | "balanced"
  | "impact_metrics"
  | "technical_deep_dive"
  | "leadership_strategy"
  | "concise_executive";

export interface TailoringPreferences {
  target_length: TailoringTargetLength;
  focus_tone: TailoringFocusTone;
  custom_guidance?: string;
}

// Updated Resume Interface
export interface Resume {
  id: string; // Assuming this is the primary key for the resume table
  name: string;
  email: string;
  created_at: string; // Keep this if it's the resume creation timestamp
  phone: string;
  location: string;
  professional_title?: string | null;
  header_note?: string | null;
  hide_phone?: boolean;
  hide_location?: boolean;
  summary: string;
  skills: string[];
  education: Education[];
  experience: Experience[];
  projects: Project[];
  certifications: Certification[];
  languages: string[];
  links: Links; // Changed to single object based on Python model
  custom_sections?: CustomSection[];
  section_order?: string[];
  hidden_sections?: string[];
  section_titles?: Record<string, string>;
  tailoring_preferences?: TailoringPreferences | null;
  curation_plan?: CurationPlan | null;
  parsed_at: string;
  last_updated?: string; // Optional field for last update timestamp
  resume_link?: string; // Optional field for resume link ur
  theme_config?: ResumeThemeConfig | null; // Optional snapshot of resume theme settings
}

// --- Multi-Stage Resume Tailoring Types ---
export type RoleFitType = "direct_match" | "adjacent_pivot";

export interface RoleGuidance {
  company: string;
  job_title: string;
  target_bullets?: number;
  key_achievements_to_highlight: string[];
  points_to_condense_or_omit: string[];
}

export interface CurationPlan {
  strategy_summary: string;
  verified_primary_identity: string;
  role_fit_type: RoleFitType;
  tenure_vs_stack_boundary: string[];
  verified_bridge_keywords: string[];
  target_role_pain_points: string[];
  selected_project_names: string[];
  selected_custom_section_ids?: string[];
  pinned_items_respected?: string[];
  selected_skills: string[];
  missing_skills_acknowledged: string[];
  experience_guidance: RoleGuidance[];
}

export type TailoringViolationCode =
  | "unheld_target_title_claim"
  | "missing_skill_leak"
  | "tenure_stack_fusion";

export interface TailoringViolation {
  code: TailoringViolationCode;
  field: "summary" | "skills" | "experience" | "projects" | "custom_sections";
  detail: string;
  matched_term?: string;
}

export interface TailoringAuditResult {
  passed: boolean;
  violations: TailoringViolation[];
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
  | "openai"
  | "anthropic"
  | "fireworks"
  | "openai_compatible";
export type LLMTier = "free" | "paid";
export type JobSearchMode = "get_hired_fast" | "dream_hunter";
export type LinkedInRelevanceStrictness = "strict" | "balanced" | "broad";
export type LinkedInSortBy = "relevance" | "recent";
export type AutomationMode = "local" | "github" | "manual";

export interface HabitState {
  current_streak: number;
  longest_streak: number;
  last_completed_date: string | null; // YYYY-MM-DD in schedule_timezone
  lives: number; // Default 1, max 2; earned via 3+ reviews/day
  life_earned_date?: string | null; // YYYY-MM-DD when today's extra life was earned
  streak_freezes_left?: number; // Legacy mirror kept for backwards compatibility
  freeze_week_key?: string | null;
  frozen_dates?: string[]; // recent auto-protected YYYY-MM-DD dates
  triage_date: string | null; // YYYY-MM-DD
  triage_count_today: number; // 3+ reviews/day earns +1 Life
  locked_date?: string | null; // YYYY-MM-DD
  locked_count_today?: number; // resets daily in schedule_timezone
  lock_prompt_dismissed_date?: string | null; // suppresses re-prompting today after Keep Triaging
  goal_completed_date?: string | null; // YYYY-MM-DD when full dailyApplyGoal was met
  xp?: number;
  total_applies?: number;
  total_reviews?: number;
  badges?: string[];
}

export type GameEvent =
  | { type: "sync" }
  | { type: "apply_submitted" }
  | { type: "triage_reviewed"; count?: number; locked?: boolean }
  | { type: "goal_updated"; dailyGoal: number }
  | { type: "dismiss_lock_prompt" };

export interface GameTransitionReward {
  streakAdvanced: boolean;
  livesEarned: number;
  livesConsumed: number;
  xpEarned: number;
  dailyGoalJustCompleted: boolean;
  unlockedBadges: string[];
}

export interface GameEvaluationResult {
  state: HabitState;
  rewards: GameTransitionReward;
}

export interface ScreeningSnippet {
  id: string;
  label: string;
  value: string;
}

export interface ScreeningVault {
  work_authorization?: string;
  sponsorship_required?: string;
  notice_period?: string;
  salary_expectation?: string;
  relocation_preference?: string;
  years_of_experience?: string;
  custom_snippets?: ScreeningSnippet[];
}

/** A screening question card in the Apply Kit, saved per job (table job_screening_questions). */
export interface JobScreeningQuestion {
  id: string;
  job_id: string;
  position: number;
  question: string;
  /** The candidate's own rough notes ("Your take"). */
  notes: string | null;
  answer: string | null;
  max_length: number | null;
  /** Set once the card is saved to the answer library. */
  library_id: string | null;
  created_at: string;
  updated_at: string;
}

/** A reusable saved Q&A (table answer_library). */
export interface AnswerLibraryEntry {
  id: string;
  question: string;
  notes: string | null;
  answer: string;
  source_job_id: string | null;
  source_company: string | null;
  created_at: string;
  updated_at: string;
}

export interface AtsEffortInfo {
  tier: "fast" | "standard" | "long";
  label: string;
  badge: string;
}

export interface ApplyProfileChips {
  name: string;
  email: string;
  phone?: string;
  location?: string;
  professional_title?: string;
  links: ResumeLinkItem[];
}

export interface AppSettings {
  id?: string;
  job_search_mode?: JobSearchMode;
  llm_provider: LLMProvider;
  llm_model: string;
  llm_api_key?: string | null;
  llm_base_url?: string | null;
  llm_tier: LLMTier;
  /** Who sorts new jobs. Empty: Google when there is a Google key, otherwise the main AI. */
  sorter_provider?: "google" | "main" | null;
  /** Google key for the sorter only. Empty: the main key, when the main AI is Gemini. */
  sorter_api_key?: string | null;
  linkedin_search_queries: string[];
  linkedin_location: string;
  linkedin_geo_id: string;
  linkedin_job_type?: string;
  linkedin_job_posting_date?: string;
  linkedin_f_wt?: string;
  linkedin_relevance_strictness?: LinkedInRelevanceStrictness;
  linkedin_sort_by?: LinkedInSortBy;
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
  automation_mode?: AutomationMode | null;
  github_repo_owner?: string | null;
  github_repo_name?: string | null;
  /** Set on a Supabase project after its data moved to this computer: cloud runs skip. */
  data_moved_to_local_at?: string | null;
  setup_step?: number;
  setup_completed?: boolean;
  daily_apply_goal?: number;
  habit_state?: HabitState | null;
  screening_vault?: ScreeningVault | null;
  appearance_palette?: string | null;
  appearance_mode?: string | null;
  created_at?: string;
  updated_at?: string;
  /** Response-only (never stored): whether an API key is saved. The key itself is never sent to the browser. */
  llm_api_key_set?: boolean;
  /** Response-only (never stored): masked hint of the saved key, e.g. "••••abcd". */
  llm_api_key_hint?: string | null;
  /** Response-only (never stored): the same two for the sorter's own key. */
  sorter_api_key_set?: boolean;
  sorter_api_key_hint?: string | null;
}

// --- Automation Runs & Telemetry Interfaces ---

export type AutomationRunStatus = "running" | "success" | "warning" | "failed" | "skipped" | "stopped";
export type AutomationWorkflowId = "visit" | "scrape_jobs" | "score_jobs" | "customize_resumes" | "job_manager" | "first_run";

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
  /** "What are you looking for?" in the user's own words (older versions; now part of the search plan). */
  search_intent?: string;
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
