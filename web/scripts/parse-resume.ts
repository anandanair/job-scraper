import "./load-env";
import fs from "fs";
import path from "path";

import { parseResumePdfDetailed } from "../src/lib/resumeParser";
import { upsertBaseResume } from "../src/lib/supabase/queries";
import { createSupabaseStaticClient } from "../src/utils/supabase/server";

async function main() {
  console.log("=== Starting Resume Parsing (TypeScript) ===");

  const supabase = createSupabaseStaticClient();
  let pdfBuffer: Buffer | null = null;

  // 1. Search for local resume.pdf candidates
  const localCandidates = [
    path.resolve(process.cwd(), "resume.pdf"),
    path.resolve(process.cwd(), "..", "resume.pdf"),
  ];
  for (const cand of localCandidates) {
    if (fs.existsSync(cand)) {
      console.log(`✓ Found local resume file at: ${cand}`);
      pdfBuffer = fs.readFileSync(cand);
      break;
    }
  }

  if (!pdfBuffer) {
    console.error("ERROR: Could not find resume.pdf locally.");
    console.error("Please place a resume.pdf in the repository root or upload your resume in the web Setup Wizard / Resume Studio.");
    process.exit(1);
  }

  // 2. Parse with AI
  console.log("Reading the PDF line by line; the AI only labels lines (contact details stay local)...");
  const { resume: parsed, unplacedCount, lineCount } = await parseResumePdfDetailed(pdfBuffer);
  console.log(`  Lines read: ${lineCount}; lines not placed (kept under "Other"): ${unplacedCount}`);

  console.log(`✓ Extraction complete!`);
  console.log(`  Candidate: ${parsed.name}`);
  console.log(`  Email: ${parsed.email}`);
  console.log(`  Skills: ${parsed.skills?.length || 0} extracted`);
  const totalExpBullets = (parsed.experience || []).reduce(
    (acc, exp) => acc + (exp.bullets?.length || 0),
    0
  );
  console.log(
    `  Experience: ${parsed.experience?.length || 0} roles extracted (${totalExpBullets} total bullets)`
  );
  const totalProjBullets = (parsed.projects || []).reduce(
    (acc, proj) => acc + (proj.bullets?.length || 0),
    0
  );
  console.log(
    `  Projects: ${parsed.projects?.length || 0} projects extracted (${totalProjBullets} total bullets)`
  );

  // 3. Upsert to Supabase base_resume table
  console.log("Saving structured resume to Supabase 'base_resume' table...");
  await upsertBaseResume(parsed);
  console.log("✓ Successfully saved parsed resume to Supabase database.");

  // 4. Also save a local JSON copy (for fallback/inspection)
  const jsonPath = path.resolve(process.cwd(), "..", "resume.json");
  fs.writeFileSync(jsonPath, JSON.stringify(parsed, null, 2), "utf-8");
  console.log(`✓ Saved copy to: ${jsonPath}`);

  console.log("=== Resume processing finished successfully! ===");
}

main().catch((err) => {
  console.error("Fatal error parsing resume:", err);
  process.exit(1);
});
