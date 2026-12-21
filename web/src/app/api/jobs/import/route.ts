import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import { convertHtmlToMarkdown } from "@/lib/scraper/html-to-markdown";
import { fetchLinkedInJobDetails } from "@/lib/scraper/linkedin";
import { fetchCareersFutureJobDetails } from "@/lib/scraper/careers-future";
import {
  fetchAshbyJobDetails,
  fetchGreenhouseJobDetails,
  fetchLeverJobDetails,
} from "@/lib/scraper/ats-boards";
import { evaluateJobFit, formatResumeToText } from "@/lib/llm";
import { getCompanyIntelligence } from "@/lib/company-intel";
import { Resume } from "@/types";
import * as cheerio from "cheerio";
import { readTextCapped, safeFetch, UnsafeUrlError } from "@/lib/net/safe-fetch";
import crypto from "crypto";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { url, title, company, location, description, salary, workplace_type } = body;

    let finalTitle = title?.trim() || "";
    let finalCompany = company?.trim() || "";
    let finalLocation = location?.trim() || "Not specified";
    let finalDescription = description?.trim() || "";
    let finalWorkplaceType = workplace_type || null;
    let provider = "imported";
    let extractedJobId = "";

    // 1. If URL is provided, try provider-specific extractors or general web fetch
    if (url && url.trim()) {
      const cleanUrl = url.trim();

      // Case A: LinkedIn URL
      if (cleanUrl.includes("linkedin.com/jobs")) {
        const idMatch = cleanUrl.match(/\/jobs\/(?:view\/)?(\d+)/);
        if (idMatch && idMatch[1]) {
          extractedJobId = idMatch[1];
          // A LinkedIn block or missing impit just means "fill in the details by hand".
          const linkedinData = await fetchLinkedInJobDetails(extractedJobId).catch((err) => {
            console.log(`[Import] LinkedIn details unavailable: ${err?.message || err}`);
            return null;
          });
          if (linkedinData) {
            finalTitle = finalTitle || linkedinData.job_title || "";
            finalCompany = finalCompany || linkedinData.company || "";
            finalLocation = finalLocation !== "Not specified" ? finalLocation : (linkedinData.location || "Not specified");
            finalDescription = finalDescription || linkedinData.description || "";
            finalWorkplaceType = finalWorkplaceType || linkedinData.workplace_type || null;
            provider = "linkedin";
          }
        }
      }

      // Case B: CareersFuture URL
      if (cleanUrl.includes("mycareersfuture.gov.sg")) {
        const idMatch = cleanUrl.match(/\/job\/([a-zA-Z0-9-]+)/);
        if (idMatch && idMatch[1]) {
          extractedJobId = idMatch[1];
          const cfData = await fetchCareersFutureJobDetails(extractedJobId);
          if (cfData) {
            finalTitle = finalTitle || cfData.job_title || "";
            finalCompany = finalCompany || cfData.company || "";
            finalLocation = "Singapore";
            finalDescription = finalDescription || cfData.description || "";
            finalWorkplaceType = finalWorkplaceType || cfData.workplace_type || null;
            provider = "careers_future";
          }
        }
      }

      // Case C: Ashby URL (e.g. jobs.ashbyhq.com/supabase/62945518-2468-4cf5-9f36-904b60f75183)
      if (!finalDescription && cleanUrl.includes("ashbyhq.com")) {
        const ashbyMatch = cleanUrl.match(/(?:jobs\.)?ashbyhq\.com\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)/i);
        if (ashbyMatch && ashbyMatch[1] && ashbyMatch[2]) {
          const companySlug = ashbyMatch[1];
          const rawJobId = ashbyMatch[2];
          const ashbyData = await fetchAshbyJobDetails(companySlug, rawJobId);
          if (ashbyData) {
            extractedJobId = ashbyData.job_id;
            finalTitle = finalTitle || ashbyData.title || "";
            finalCompany = finalCompany || ashbyData.company || "";
            finalLocation = finalLocation !== "Not specified" ? finalLocation : (ashbyData.location || "Not specified");
            finalDescription = finalDescription || ashbyData.description || "";
            finalWorkplaceType = finalWorkplaceType || ashbyData.workplace_type || null;
            provider = "ashby";
          }
        }
      }

      // Case D: Greenhouse URL (e.g. boards.greenhouse.io/stripe/jobs/8172487 or embed)
      if (!finalDescription && cleanUrl.includes("greenhouse.io")) {
        const ghMatch =
          cleanUrl.match(/(?:boards|job-boards)\.greenhouse\.io\/([a-zA-Z0-9_-]+)\/jobs\/(\d+)/i) ||
          cleanUrl.match(/boards\.greenhouse\.io\/embed\/job_app\?.*for=([a-zA-Z0-9_-]+).*token=(\d+)/i);
        if (ghMatch && ghMatch[1] && ghMatch[2]) {
          const companySlug = ghMatch[1];
          const rawJobId = ghMatch[2];
          const ghData = await fetchGreenhouseJobDetails(companySlug, rawJobId);
          if (ghData) {
            extractedJobId = ghData.job_id;
            finalTitle = finalTitle || ghData.title || "";
            finalCompany = finalCompany || ghData.company || "";
            finalLocation = finalLocation !== "Not specified" ? finalLocation : (ghData.location || "Not specified");
            finalDescription = finalDescription || ghData.description || "";
            finalWorkplaceType = finalWorkplaceType || ghData.workplace_type || null;
            provider = "greenhouse";
          }
        }
      }

      // Case E: Lever URL (e.g. jobs.lever.co/palantir/6ed76ce8-4156-4b60-b120-403538bd66cd)
      if (!finalDescription && cleanUrl.includes("lever.co")) {
        const leverMatch = cleanUrl.match(/(?:jobs\.)?lever\.co\/([a-zA-Z0-9_-]+)\/([a-f0-9-]+)/i);
        if (leverMatch && leverMatch[1] && leverMatch[2]) {
          const companySlug = leverMatch[1];
          const rawJobId = leverMatch[2];
          const leverData = await fetchLeverJobDetails(companySlug, rawJobId);
          if (leverData) {
            extractedJobId = leverData.job_id;
            finalTitle = finalTitle || leverData.title || "";
            finalCompany = finalCompany || leverData.company || "";
            finalLocation = finalLocation !== "Not specified" ? finalLocation : (leverData.location || "Not specified");
            finalDescription = finalDescription || leverData.description || "";
            finalWorkplaceType = finalWorkplaceType || leverData.workplace_type || null;
            provider = "lever";
          }
        }
      }

      // Case F: General URL fallback if description is still empty
      if (!finalDescription) {
        try {
          // SSRF guard: only public http(s) hosts, every redirect re-checked, body capped.
          const pageRes = await safeFetch(cleanUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
              Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            },
            timeoutMs: 15000,
          });
          const contentType = pageRes.headers.get("content-type") || "";
          const isHtml = !contentType || /text\/html|application\/xhtml\+xml/i.test(contentType);

          if (pageRes.ok && isHtml) {
            const html = await readTextCapped(pageRes, 5 * 1024 * 1024);
            const $ = cheerio.load(html);

            // Attempt to extract Schema.org JobPosting JSON-LD before removing script tags
            $('script[type="application/ld+json"]').each((_, elem) => {
              if (finalDescription) return;
              try {
                const rawJson = $(elem).html();
                if (!rawJson) return;
                const parsed = JSON.parse(rawJson);
                const candidates = Array.isArray(parsed)
                  ? parsed
                  : parsed["@graph"] && Array.isArray(parsed["@graph"])
                    ? parsed["@graph"]
                    : [parsed];

                const jobPosting = candidates.find(
                  (c) =>
                    c &&
                    (c["@type"] === "JobPosting" ||
                      (Array.isArray(c["@type"]) && c["@type"].includes("JobPosting")))
                );

                if (jobPosting) {
                  if (!finalTitle && jobPosting.title) {
                    finalTitle = String(jobPosting.title).trim();
                  }
                  if (!finalCompany && jobPosting.hiringOrganization?.name) {
                    finalCompany = String(jobPosting.hiringOrganization.name).trim();
                  }
                  if (finalLocation === "Not specified" && jobPosting.jobLocation) {
                    const locObj = Array.isArray(jobPosting.jobLocation) ? jobPosting.jobLocation[0] : jobPosting.jobLocation;
                    const addr = locObj?.address;
                    if (typeof addr === "string") {
                      finalLocation = addr;
                    } else if (addr && typeof addr === "object") {
                      const parts = [addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean);
                      if (parts.length > 0) finalLocation = parts.join(", ");
                    }
                  }
                  if (!finalWorkplaceType) {
                    if (jobPosting.jobLocationType === "TELECOMMUTE" || jobPosting.applicantLocationRequirements) {
                      finalWorkplaceType = "remote";
                    }
                  }
                  if (!finalDescription && jobPosting.description) {
                    finalDescription = convertHtmlToMarkdown(String(jobPosting.description));
                  }
                }
              } catch {
                // Ignore JSON-LD parse errors
              }
            });

            // Strip non-content tags for standard HTML body fallback
            $("script, style, noscript, nav, footer, header, svg").remove();

            if (!finalTitle) {
              const h1 = $("h1").first().text().trim();
              const pageTitle = $("title").text().trim();
              finalTitle = h1 || pageTitle.split(/[-|]/)[0].trim() || "Imported Job";
            }

            if (!finalCompany) {
              const ogSite = $('meta[property="og:site_name"]').attr("content");
              finalCompany = ogSite || "Unknown Company";
            }

            // Look for main body if JSON-LD did not provide a description
            if (!finalDescription) {
              const mainContent = $("main, article, [role='main'], div[class*='job'], div[class*='description']").first();
              const rawBody = mainContent.length > 0 ? mainContent.html() || "" : $("body").html() || "";
              finalDescription = convertHtmlToMarkdown(rawBody);
            }
          }
        } catch (fetchErr: any) {
          if (fetchErr instanceof UnsafeUrlError) {
            return NextResponse.json({ error: `URL not allowed: ${fetchErr.message}` }, { status: 400 });
          }
          console.warn("[ImportJob] Could not auto-fetch URL:", fetchErr.message);
        }
      }
    }

    if (!finalTitle || !finalDescription) {
      return NextResponse.json(
        { error: "Could not extract job title or description. Please provide them manually." },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const jobId = extractedJobId || `imported_${crypto.randomBytes(6).toString("hex")}`;

    // Infer workplace type if not set
    if (!finalWorkplaceType) {
      const combined = `${finalTitle} ${finalLocation} ${finalDescription.slice(0, 1000)}`.toLowerCase();
      if (combined.includes("remote")) finalWorkplaceType = "remote";
      else if (combined.includes("hybrid")) finalWorkplaceType = "hybrid";
      else finalWorkplaceType = "onsite";
    }

    const newJobPayload = {
      job_id: jobId,
      company: finalCompany || "Unknown Company",
      job_title: finalTitle,
      level: "Not specified",
      location: finalLocation,
      description: finalDescription,
      provider,
      workplace_type: finalWorkplaceType,
      application_url: url ? url.trim() : null,
      status: "new",
      job_state: "new",
      is_active: true,
      scraped_at: new Date().toISOString(),
      last_checked: new Date().toISOString(),
    };

    const { data: insertedJob, error: insertError } = await supabase
      .from("jobs")
      .upsert(newJobPayload, { onConflict: "job_id" })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    let returnJob = insertedJob;

    // Trigger AI Scoring in background or immediately
    try {
      const { data: baseResumeData } = await supabase
        .from("base_resume")
        .select("resume_data")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (baseResumeData?.resume_data) {
        const { data: dbSettings } = await supabase
          .from("app_settings")
          .select("dream_job_profile, job_search_mode")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        const searchMode = (dbSettings?.job_search_mode as any) || "get_hired_fast";

        // Fetch Stage 1 company intelligence only in Dream Hunter mode
        let companyIntel = null;
        if (searchMode === "dream_hunter" && finalCompany) {
          try {
            companyIntel = await getCompanyIntelligence(
              finalCompany,
              finalLocation !== "Not specified" ? finalLocation : "Singapore",
              supabase,
              false,
              {
                applicationUrl: url ? url.trim() : null,
                jobTitle: finalTitle,
              }
            );
          } catch (intelErr: any) {
            console.warn("[ImportJob] Could not fetch company intel:", intelErr.message);
          }
        }

        const resumeText = formatResumeToText(baseResumeData.resume_data as Resume);
        const evalResult = await evaluateJobFit(
          resumeText,
          {
            job_id: jobId,
            job_title: finalTitle,
            company: finalCompany,
            level: "Not specified",
            description: finalDescription,
          },
          dbSettings?.dream_job_profile,
          searchMode,
          companyIntel
        );

        if (evalResult) {
          const { data: updatedJob } = await supabase
            .from("jobs")
            .update({
              resume_score: evalResult.resume_score,
              dream_score: evalResult.dream_score,
              total_score: evalResult.total_score,
              score_breakdown: evalResult.score_breakdown,
              resume_score_stage: "initial",
            })
            .eq("job_id", jobId)
            .select()
            .single();

          if (updatedJob) {
            returnJob = updatedJob;
          }
        }
      }
    } catch (scoreErr) {
      console.warn("[ImportJob] Scoring failed after import:", scoreErr);
    }

    return NextResponse.json({ success: true, job: returnJob });
  } catch (err: any) {
    console.error("[ImportJob] Unexpected error:", err);
    return NextResponse.json({ error: err.message || "Failed to import job" }, { status: 500 });
  }
}
