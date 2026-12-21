import { NextResponse } from "next/server";
import { detectInstallEnvironment, UPSTREAM_OWNER, UPSTREAM_REPO } from "@/lib/system/releases";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      token?: string;
      owner?: string;
      repo?: string;
    };

    const token = body.token?.trim();
    if (!token) {
      return NextResponse.json(
        {
          error:
            "A GitHub Personal Access Token (with 'repo' and 'workflow' scopes) is required to sync your fork.",
        },
        { status: 400 }
      );
    }

    let savedOwner: string | null = null;
    let savedRepo: string | null = null;

    if (isSupabaseConfigured()) {
      try {
        const supabase = createSupabaseStaticClient();
        const { data } = await supabase
          .from("app_settings")
          .select("github_repo_owner, github_repo_name")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        savedOwner = data?.github_repo_owner || null;
        savedRepo = data?.github_repo_name || null;
      } catch {
        // ignore
      }
    }

    const env = detectInstallEnvironment(savedOwner, savedRepo);
    const owner = body.owner?.trim() || env.originOwner;
    const repo = body.repo?.trim() || env.originRepo || UPSTREAM_REPO;

    if (!owner || owner.toLowerCase() === UPSTREAM_OWNER.toLowerCase()) {
      return NextResponse.json(
        { error: "No personal GitHub fork was detected to sync." },
        { status: 400 }
      );
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Shortlisted-ForkSync",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    };

    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
    });
    if (!repoRes.ok) {
      const errData = await repoRes.json().catch(() => ({}));
      return NextResponse.json(
        {
          error: `Could not access ${owner}/${repo}: ${
            errData.message || repoRes.statusText
          }`,
        },
        { status: repoRes.status }
      );
    }

    const repoMeta = await repoRes.json();
    const defaultBranch = String(repoMeta.default_branch || "main");

    const mergeRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/merge-upstream`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ branch: defaultBranch }),
      }
    );

    const mergeData = await mergeRes.json().catch(() => ({}));

    if (!mergeRes.ok) {
      const rawMsg = String(mergeData.message || mergeRes.statusText || "");
      const lower = rawMsg.toLowerCase();

      if (lower.includes("workflow")) {
        return NextResponse.json(
          {
            error:
              "GitHub rejected the sync because your token is missing the 'workflow' scope (needed when upstream updates .github/workflows). Create a token with both 'repo' and 'workflow' scopes, or click 'Sync fork' directly on GitHub.",
            forkUrl: `https://github.com/${owner}/${repo}`,
          },
          { status: 403 }
        );
      }

      if (mergeRes.status === 409) {
        return NextResponse.json(
          {
            error:
              "Your fork has local commits that conflict with upstream. Open your fork on GitHub and resolve or discard changes via 'Sync fork'.",
            forkUrl: `https://github.com/${owner}/${repo}`,
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          error: rawMsg || `Failed to sync fork (${mergeRes.status}).`,
          forkUrl: `https://github.com/${owner}/${repo}`,
        },
        { status: mergeRes.status }
      );
    }

    return NextResponse.json({
      success: true,
      owner,
      repo,
      branch: defaultBranch,
      mergeType: mergeData.merge_type || "fast-forward",
      message:
        mergeData.message ||
        `Successfully synced ${owner}/${repo} (${defaultBranch}) with upstream.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to sync GitHub fork." },
      { status: 500 }
    );
  }
}
