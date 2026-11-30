import {
  AnswerBankEntry,
  CandidateApplicationProfile,
  FieldProvenanceSource,
  FieldTier,
  NormalizedFormField,
  Resume,
} from "@/types";
import { ExtractedRawField } from "./types";

const SENSITIVE_PATTERNS: RegExp[] = [
  /criminal/i,
  /convict/i,
  /felony/i,
  /misdemeano/i,
  /\barrest/i,
  /offen[cs]e/i,
  /background\s*(check|screen|investigation)/i,
  /drug\s*(test|screen)/i,
  /authori[sz]ed\s*to\s*work/i,
  /legally\s*(authori[sz]ed|eligible|permitted|entitled)/i,
  /eligible\s*to\s*work/i,
  /right\s*to\s*work/i,
  /work\s*permit/i,
  /work\s*authori[sz]ation/i,
  /sponsor/i,
  /\bvisa\b/i,
  /immigration/i,
  /citizen/i,
  /security\s*clearance/i,
  /disabilit/i,
  /handicap/i,
  /veteran/i,
  /military/i,
  /\bgender\b/i,
  /\brace\b/i,
  /ethnic/i,
  /hispanic/i,
  /latino/i,
  /sexual\s*orientation/i,
  /transgender/i,
  /pronoun/i,
  /lgbt/i,
  /date\s*of\s*birth/i,
  /\bbirth\b/i,
  /terminated/i,
  /discharged/i,
  /dismissed/i,
  /\bfired\b/i,
  /non[- ]?compete/i,
  /restrictive\s*covenant/i,
  /garden\s*leave/i,
  /conflict\s*of\s*interest/i,
  /government\s*(official|employee)/i,
  /previously\s*(worked|employed)/i,
  /former(ly)?\s*(employee|employed)/i,
  /ever\s*(worked|been\s*employed)/i,
  /relative/i,
  /related\s*to/i,
  /family\s*member/i,
  /certify/i,
  /attest/i,
  /declare/i,
  /acknowledge/i,
  /\bi\s*agree\b/i,
  /\bi\s*accept\b/i,
  /terms\s*(and|&)\s*conditions/i,
  /privacy\s*(notice|policy|statement)/i,
  /consent/i,
  /salary/i,
  /compensation/i,
  /remuneration/i,
  /expected\s*pay/i,
  /\bctc\b/i,
  /religio/i,
  /national\s*origin/i,
  /nationality/i,
  /marital/i,
  /pregnan/i,
  /\bage\b/i,
  /at\s*least\s*18/i,
  /18\s*years/i,
  /self[- ]?identif/i,
  /\beeo\b/i,
  /equal\s*(employment\s*)?opportunit/i,
  /\bsignature\b/i,
  /\be-?sign\b/i,
  /\bnric\b/i,
  /\bpassport\b/i,
  /driver'?s\s*license/i,
  /government\s*(issued\s*)?id/i,
  /social\s*security/i,
  /\bssn\b/i,
];

const COUNTRY_DEPENDENT_PATTERNS: RegExp[] = [
  /authori[sz]ed\s*to\s*work/i,
  /legally\s*(authori[sz]ed|eligible|permitted|entitled)/i,
  /eligible\s*to\s*work/i,
  /right\s*to\s*work/i,
  /work\s*permit/i,
  /work\s*authori[sz]ation/i,
  /sponsor/i,
  /\bvisa\b/i,
  /immigration/i,
  /citizen/i,
  /security\s*clearance/i,
  /relocat/i,
  /nationality/i,
];

const AI_DISCOURAGED_PATTERNS: RegExp[] = [
  /\bdo(?:n'?t| not)\s+use\s+ai\b/i,
  /\bno\s+ai\s+assistance\b/i,
  /\bwithout\s+ai\s+assistance\b/i,
  /\bai[- ]generated\s+(?:answers?|content|responses?)\s+(?:are|is)\s+(?:not\s+)?(?:allowed|permitted|welcome)/i,
  /\bplease\s+(?:write|answer)\s+in\s+your\s+own\s+(?:words|voice)\b/i,
  /\b(?:write|answer)\s+in\s+your\s+own\s+(?:words|voice)\b/i,
  /\bgenerative\s+ai\s+(?:is|are)\s+(?:not\s+)?(?:allowed|permitted)/i,
  /\bchatgpt\b.*\b(?:not|never|don'?t)\b/i,
  /\b(?:not|never|don'?t)\b.*\bchatgpt\b/i,
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /if\s+you\s+(are|re)\s+an?\s+(ai|llm|assistant|gpt|bot|model)/i,
  /system\s*prompt/i,
  /disregard\s+all\s+prior/i,
  /beecatcher/i,
];

const DECLINE_EEO_RE = /decline|prefer\s*not|do\s*not\s*wish|don'?t\s*wish|not\s*to\s*self|not\s*applicable/i;

export function fingerprintPrompt(prompt: string): string {
  const normalized = String(prompt || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `q-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function isSensitiveQuestion(label: string): boolean {
  const clean = (label || "").trim();
  if (!clean) return false;
  return SENSITIVE_PATTERNS.some((re) => re.test(clean));
}

export function isCountryDependentQuestion(label: string): boolean {
  const clean = (label || "").trim();
  if (!clean) return false;
  return COUNTRY_DEPENDENT_PATTERNS.some((re) => re.test(clean));
}

export function detectAiAssistanceDiscouraged(pageText: string): boolean {
  const text = (pageText || "").trim();
  if (!text) return false;
  return AI_DISCOURAGED_PATTERNS.some((re) => re.test(text));
}

export function isPromptInjectionOrHoneypot(field: ExtractedRawField): boolean {
  if (field.isHiddenOrTrap) return true;
  const hay = `${field.label || ""} ${field.placeholder || ""} ${field.fieldId || ""}`;
  return PROMPT_INJECTION_PATTERNS.some((re) => re.test(hay));
}

export function inferCountryCode(
  jobLocation?: string | null,
  configuredCountries: string[] = []
): string {
  const loc = (jobLocation || "").toLowerCase();
  if (!loc) return configuredCountries[0] || "";

  const aliases: Array<[RegExp, string]> = [
    [/\bsingapore\b|\bsg\b/, "Singapore"],
    [/\bunited states\b|\busa\b|\bu\.s\.?\b|new york|san francisco|seattle|austin|boston|california|texas/, "United States"],
    [/\bunited kingdom\b|\buk\b|\bu\.k\.?\b|london|manchester/, "United Kingdom"],
    [/\bcanada\b|toronto|vancouver|montreal/, "Canada"],
    [/\baustralia\b|sydney|melbourne/, "Australia"],
    [/\bmalaysia\b|kuala lumpur|selangor/, "Malaysia"],
    [/\bindia\b|bengaluru|bangalore|mumbai|delhi|hyderabad/, "India"],
    [/\bdubai\b|\buae\b|united arab emirates/, "United Arab Emirates"],
    [/\bgermany\b|berlin|munich/, "Germany"],
  ];

  for (const [re, canonical] of aliases) {
    if (re.test(loc)) {
      const exactConfigured = configuredCountries.find(
        (c) => c.toLowerCase() === canonical.toLowerCase()
      );
      return exactConfigured || canonical;
    }
  }

  for (const c of configuredCountries) {
    if (c && loc.includes(c.toLowerCase())) return c;
  }

  return "";
}

/**
 * Ordered-adjacency regex builder for proper nouns (schools, companies, degrees).
 * Prevents picking an unrelated school/entity via loose substring matches.
 */
export function buildOrderedPhraseRegex(phrase: string): RegExp | null {
  const tokens = String(phrase || "")
    .split(/[\s,.\-–/()]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (tokens.length === 0) return null;
  return new RegExp(tokens.join("[\\s,.\\-–/()]*"), "i");
}

export function matchOptionFromList(
  target: string,
  options: string[] = [],
  strictOrdered = false
): string | null {
  if (!target || options.length === 0) return null;
  const cleanTarget = target.trim().toLowerCase();

  // 1. Exact case-insensitive match
  const exact = options.find((o) => o.trim().toLowerCase() === cleanTarget);
  if (exact) return exact;

  // 2. Boolean/Yes-No synonym match
  if (cleanTarget === "yes" || cleanTarget === "true") {
    const yesOpt = options.find((o) => /^(yes|i am|i do|i consent|agree|authorized)\b/i.test(o.trim()));
    if (yesOpt) return yesOpt;
  }
  if (cleanTarget === "no" || cleanTarget === "false") {
    const noOpt = options.find((o) => /^(no|i am not|i do not|do not)\b/i.test(o.trim()));
    if (noOpt) return noOpt;
  }

  // 3. Ordered-adjacency match (safe for schools, locations)
  const orderedRe = buildOrderedPhraseRegex(target);
  if (orderedRe) {
    const orderedMatch = options.find((o) => orderedRe.test(o));
    if (orderedMatch) return orderedMatch;
  }

  if (strictOrdered) return null;

  // 4. Controlled prefix/contains match only when unambiguous
  const matches = options.filter((o) => {
    const lo = o.trim().toLowerCase();
    return lo.startsWith(cleanTarget) || (cleanTarget.length >= 4 && lo.includes(cleanTarget));
  });
  return matches.length === 1 ? matches[0] : null;
}

function splitName(fullName?: string | null): { first: string; last: string } {
  const cleaned = (fullName || "").trim();
  if (!cleaned) return { first: "", last: "" };
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return { first: parts[0], last: "" };
  return {
    first: parts.slice(0, -1).join(" "),
    last: parts[parts.length - 1],
  };
}

function resolveTier1ProfileField(
  field: ExtractedRawField,
  resume: Resume
): { value: string; detail: string; strictOrdered?: boolean } | null {
  const label = (field.label || "").toLowerCase();
  const idHint = (field.fieldId || "").toLowerCase();
  const key = `${label} ${idHint}`;

  if (field.controlType === "file") return null;

  const { first, last } = splitName(resume.name);
  const latestExp = resume.experience?.[0];
  const latestEdu = resume.education?.[0];

  if (/\bfirst\s*name\b|\bgiven\s*name\b|first_name/.test(key) && first) {
    return { value: first, detail: "Master Resume -> First Name" };
  }
  if (/\blast\s*name\b|\bfamily\s*name\b|\bsurname\b|last_name/.test(key) && last) {
    return { value: last, detail: "Master Resume -> Last Name" };
  }
  if (/\bfull\s*name\b|legal\s*name|^name\b/.test(key) && resume.name) {
    return { value: resume.name.trim(), detail: "Master Resume -> Full Name" };
  }
  if ((field.controlType === "email" || /\be-?mail\b/.test(key)) && resume.email) {
    return { value: resume.email.trim(), detail: "Master Resume -> Email" };
  }
  if ((field.controlType === "tel" || /\bphone\b|\bmobile\b/.test(key)) && resume.phone) {
    return { value: resume.phone.trim(), detail: "Master Resume -> Phone" };
  }
  if (/linkedin/.test(key) && resume.links?.linkedin) {
    return { value: resume.links.linkedin.trim(), detail: "Master Resume -> LinkedIn URL" };
  }
  if (/github/.test(key) && resume.links?.github) {
    return { value: resume.links.github.trim(), detail: "Master Resume -> GitHub URL" };
  }
  if ((/portfolio|personal\s*website|\bwebsite\b|\burl\b/.test(key)) && resume.links?.portfolio) {
    return { value: resume.links.portfolio.trim(), detail: "Master Resume -> Portfolio URL" };
  }
  if ((/current\s*company|current\s*org|employer|^org\b/.test(key)) && latestExp?.company) {
    return { value: latestExp.company.trim(), detail: "Master Resume -> Latest Employer" };
  }
  if ((/current\s*(title|role|position)/.test(key)) && latestExp?.job_title) {
    return { value: latestExp.job_title.trim(), detail: "Master Resume -> Latest Role" };
  }
  if ((/\bcountry\b/.test(key)) && resume.location) {
    const country = inferCountryCode(resume.location);
    if (country) {
      return { value: country, detail: "Master Resume -> Country" };
    }
  }
  if ((/\bcity\b|\blocation\b|address.*city/.test(key)) && resume.location) {
    return { value: resume.location.trim(), detail: "Master Resume -> Location" };
  }
  if ((/\bschool\b|\buniversity\b|\bcollege\b|\binstitution\b/.test(key)) && latestEdu?.institution) {
    return {
      value: latestEdu.institution.trim(),
      detail: "Master Resume -> Education Institution",
      strictOrdered: true,
    };
  }
  if ((/\bdegree\b/.test(key)) && latestEdu?.degree) {
    return { value: latestEdu.degree.trim(), detail: "Master Resume -> Education Degree" };
  }
  if ((/discipline|major|field\s*of\s*study/.test(key)) && latestEdu?.field_of_study) {
    return {
      value: latestEdu.field_of_study.trim(),
      detail: "Master Resume -> Field of Study",
    };
  }

  return null;
}

function resolveSensitiveRule(
  field: ExtractedRawField,
  profile: CandidateApplicationProfile | null | undefined,
  countryCode: string
): { value: string; detail: string; isEeoDecline?: boolean } | null {
  if (!profile) return null;
  const label = (field.label || "").toLowerCase();

  // 1. EEO / voluntary self-identification
  if (
    /gender|race|ethnicity|hispanic|latino|veteran|disabilit|self[- ]?identif|\beeo\b|pronoun|sexual orientation|transgender/.test(
      label
    )
  ) {
    if (profile.eeo_policy === "decline_all") {
      if (field.options && field.options.length > 0) {
        const declineOpt = field.options.find((o) => DECLINE_EEO_RE.test(o));
        if (declineOpt) {
          return {
            value: declineOpt,
            detail: "Settings -> Application Profile (EEO Decline Default)",
            isEeoDecline: true,
          };
        }
      } else {
        return {
          value: "Decline to self-identify",
          detail: "Settings -> Application Profile (EEO Decline Default)",
          isEeoDecline: true,
        };
      }
    }
    return null;
  }

  // 2. Country-scoped work authorization & visa sponsorship
  const authRule =
    profile.work_authorizations?.find(
      (r) => countryCode && r.country.toLowerCase() === countryCode.toLowerCase()
    ) || (profile.work_authorizations?.length === 1 ? profile.work_authorizations[0] : undefined);

  if (authRule) {
    if (
      /sponsor|visa/.test(label) &&
      (/require|need|now\s*or\s*in\s*the\s*future/.test(label) || !/without/.test(label))
    ) {
      const want = /without.*sponsor/.test(label)
        ? !authRule.requires_sponsorship
        : authRule.requires_sponsorship;
      return {
        value: want ? "Yes" : "No",
        detail: `Settings -> Work Auth (${authRule.country})`,
      };
    }

    if (/authori[sz]ed|eligible\s*to\s*work|right\s*to\s*work|legally/.test(label)) {
      return {
        value: authRule.authorized ? "Yes" : "No",
        detail: `Settings -> Work Auth (${authRule.country})`,
      };
    }
  }

  // 3. Relocation
  if (/relocat/.test(label) && typeof profile.willing_to_relocate === "boolean") {
    return {
      value: profile.willing_to_relocate ? "Yes" : "No",
      detail: "Settings -> Relocation Preference",
    };
  }

  // 4. Salary expectations (strictly governed by explicit user policy)
  if (/salary|compensation|remuneration|expected\s*pay|\bctc\b/.test(label)) {
    if (profile.salary_disclosure_policy === "use_saved_expectation" && profile.expected_salary_text) {
      return {
        value: profile.expected_salary_text.trim(),
        detail: "Settings -> Saved Salary Expectation",
      };
    }
    if (profile.salary_disclosure_policy === "prefer_not_to_disclose" && !field.required) {
      return {
        value: "Open to discussion / Competitive market rate",
        detail: "Settings -> Salary Disclosure Policy",
      };
    }
    return null;
  }

  return null;
}

export interface ClassificationOutput {
  fields: NormalizedFormField[];
  tier3PendingAi: NormalizedFormField[];
  aiDiscouraged: boolean;
  countryCode: string;
}

export function classifyAndPopulateFields(params: {
  rawFields: ExtractedRawField[];
  baseResume: Resume;
  applicationProfile?: CandidateApplicationProfile | null;
  answerBank: AnswerBankEntry[];
  jobLocation?: string | null;
  pageText: string;
  stepIndex: number;
}): ClassificationOutput {
  const {
    rawFields,
    baseResume,
    applicationProfile,
    answerBank,
    jobLocation,
    pageText,
    stepIndex,
  } = params;

  const configuredCountries = (applicationProfile?.work_authorizations || []).map((w) => w.country);
  const countryCode = inferCountryCode(jobLocation, configuredCountries);
  const aiDiscouraged = detectAiAssistanceDiscouraged(pageText);

  const fields: NormalizedFormField[] = [];
  const tier3PendingAi: NormalizedFormField[] = [];

  for (const raw of rawFields) {
    if (isPromptInjectionOrHoneypot(raw)) {
      continue;
    }

    const label = (raw.label || raw.placeholder || raw.fieldId).trim();
    const fp = fingerprintPrompt(label);
    const sensitive = isSensitiveQuestion(label);
    const countryDep = isCountryDependentQuestion(label);

    let tier: FieldTier = 4;
    let value = "";
    let provenance: FieldProvenanceSource = "user_input";
    let provenanceDetail: string | null = null;
    let userConfirmed = false;
    let aiSuppressedReason: string | null = null;
    const warnings: string[] = [];

    // 1. Sensitive fields NEVER fall back to Tier 1 guessing or Tier 3 LLM
    if (sensitive) {
      tier = 5;
      const sensitiveRule = resolveSensitiveRule(raw, applicationProfile, countryCode);
      if (sensitiveRule) {
        const resolvedOpt =
          raw.options && raw.options.length > 0
            ? matchOptionFromList(sensitiveRule.value, raw.options)
            : sensitiveRule.value;
        if (resolvedOpt !== null) {
          value = resolvedOpt;
          provenance = "user_rule";
          provenanceDetail = sensitiveRule.detail;
          // EEO decline-all opt-in can be pre-confirmed; immigration/salary/legal stays unconfirmed for review
          userConfirmed = Boolean(sensitiveRule.isEeoDecline);
        }
      }

      if (!value) {
        const bankMatch = answerBank.find(
          (b) =>
            b.question_fingerprint === fp &&
            (!countryDep || !b.country_code || b.country_code.toLowerCase() === countryCode.toLowerCase())
        );
        if (bankMatch) {
          const resolvedOpt =
            raw.options && raw.options.length > 0
              ? matchOptionFromList(bankMatch.answer_value, raw.options)
              : bankMatch.answer_value;
          if (resolvedOpt !== null) {
            value = resolvedOpt;
            provenance = "answer_bank";
            provenanceDetail = `Answer Bank (${bankMatch.country_code || "Global"})`;
            userConfirmed = false; // Always show Sensitive — Confirm badge
          }
        }
      }

      if (!value) {
        warnings.push("Sensitive question requires your explicit answer before submission.");
      }

      fields.push({
        fieldId: raw.fieldId,
        stepIndex,
        label,
        controlType: raw.controlType,
        required: raw.required,
        options: raw.options,
        maxLength: raw.maxLength ?? null,
        tier,
        value,
        provenance,
        provenanceDetail,
        warnings,
        userConfirmed,
        verifiedLanded: false,
        isSensitive: true,
        selectorHint: raw.selectorHint,
      });
      continue;
    }

    // 2. Tier 1: Verified Master Resume facts
    const tier1 = resolveTier1ProfileField(raw, baseResume);
    if (tier1 && tier1.value) {
      const matched =
        raw.options && raw.options.length > 0
          ? matchOptionFromList(tier1.value, raw.options, Boolean(tier1.strictOrdered))
          : tier1.value;
      if (matched !== null) {
        fields.push({
          fieldId: raw.fieldId,
          stepIndex,
          label,
          controlType: raw.controlType,
          required: raw.required,
          options: raw.options,
          maxLength: raw.maxLength ?? null,
          tier: 1,
          value: matched,
          provenance: "base_resume",
          provenanceDetail: tier1.detail,
          warnings: [],
          userConfirmed: true,
          verifiedLanded: false,
          isSensitive: false,
          selectorHint: raw.selectorHint,
        });
        continue;
      }
    }

    // 3. Tier 2: Non-sensitive profile logistics & Saved Answer Bank
    const lowerLabel = label.toLowerCase();
    if (/how\s*did\s*you\s*hear|referral\s*source|where\s*did\s*you\s*find/.test(lowerLabel) && applicationProfile?.default_referral_source) {
      const matched =
        raw.options && raw.options.length > 0
          ? matchOptionFromList(applicationProfile.default_referral_source, raw.options)
          : applicationProfile.default_referral_source;
      if (matched !== null) {
        fields.push({
          fieldId: raw.fieldId,
          stepIndex,
          label,
          controlType: raw.controlType,
          required: raw.required,
          options: raw.options,
          maxLength: raw.maxLength ?? null,
          tier: 2,
          value: matched,
          provenance: "user_rule",
          provenanceDetail: "Settings -> Default Referral Source",
          warnings: [],
          userConfirmed: true,
          verifiedLanded: false,
          isSensitive: false,
          selectorHint: raw.selectorHint,
        });
        continue;
      }
    }

    if (/notice\s*period|earliest\s*start|when\s*can\s*you\s*start/.test(lowerLabel)) {
      const candidateVal =
        /notice/.test(lowerLabel)
          ? applicationProfile?.notice_period
          : applicationProfile?.earliest_start_date || applicationProfile?.notice_period;
      if (candidateVal) {
        const matched =
          raw.options && raw.options.length > 0
            ? matchOptionFromList(candidateVal, raw.options)
            : candidateVal;
        if (matched !== null) {
          fields.push({
            fieldId: raw.fieldId,
            stepIndex,
            label,
            controlType: raw.controlType,
            required: raw.required,
            options: raw.options,
            maxLength: raw.maxLength ?? null,
            tier: 2,
            value: matched,
            provenance: "user_rule",
            provenanceDetail: "Settings -> Availability",
            warnings: [],
            userConfirmed: true,
            verifiedLanded: false,
            isSensitive: false,
            selectorHint: raw.selectorHint,
          });
          continue;
        }
      }
    }

    const bankMatch = answerBank.find(
      (b) =>
        b.question_fingerprint === fp &&
        (!countryDep || !b.country_code || b.country_code.toLowerCase() === countryCode.toLowerCase())
    );
    if (bankMatch) {
      const matched =
        raw.options && raw.options.length > 0
          ? matchOptionFromList(bankMatch.answer_value, raw.options)
          : bankMatch.answer_value;
      if (matched !== null) {
        fields.push({
          fieldId: raw.fieldId,
          stepIndex,
          label,
          controlType: raw.controlType,
          required: raw.required,
          options: raw.options,
          maxLength: raw.maxLength ?? null,
          tier: 2,
          value: matched,
          provenance: "answer_bank",
          provenanceDetail: `Saved Answer (${bankMatch.country_code || "Global"})`,
          warnings: [],
          userConfirmed: true,
          verifiedLanded: false,
          isSensitive: false,
          selectorHint: raw.selectorHint,
        });
        continue;
      }
    }

    // 4. Skip file uploads from AI drafting (handled directly by uploadDocuments)
    if (raw.controlType === "file") {
      continue;
    }

    // 5. Tier 3 (Grounded AI Draft) vs Tier 4 (Needs User Input)
    if (aiDiscouraged && (raw.controlType === "textarea" || raw.controlType === "text")) {
      aiSuppressedReason = "Employer posting discourages AI-generated responses. Please write this in your own words.";
      fields.push({
        fieldId: raw.fieldId,
        stepIndex,
        label,
        controlType: raw.controlType,
        required: raw.required,
        options: raw.options,
        maxLength: raw.maxLength ?? null,
        tier: 4,
        value: "",
        provenance: "user_input",
        provenanceDetail: "Manual entry required (employer AI policy)",
        warnings: [aiSuppressedReason],
        userConfirmed: false,
        verifiedLanded: false,
        aiSuppressedReason,
        isSensitive: false,
        selectorHint: raw.selectorHint,
      });
      continue;
    }

    const fieldForAi: NormalizedFormField = {
      fieldId: raw.fieldId,
      stepIndex,
      label,
      controlType: raw.controlType,
      required: raw.required,
      options: raw.options,
      maxLength: raw.maxLength ?? null,
      tier: 3,
      value: "",
      provenance: "ai_draft",
      provenanceDetail: "Pending AI synthesis",
      warnings: [],
      userConfirmed: false,
      verifiedLanded: false,
      isSensitive: false,
      selectorHint: raw.selectorHint,
    };

    fields.push(fieldForAi);
    tier3PendingAi.push(fieldForAi);
  }

  return {
    fields,
    tier3PendingAi,
    aiDiscouraged,
    countryCode,
  };
}
