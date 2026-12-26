export interface GitRepoInfo {
  detected: boolean;
  owner?: string | null;
  repo: string;
  isUpstream: boolean;
  upstreamOwner: string;
  upstreamRepo: string;
}

export const NO_REPO: GitRepoInfo = {
  detected: false,
  owner: null,
  repo: "shortlisted",
  isUpstream: true,
  upstreamOwner: "anandanair",
  upstreamRepo: "shortlisted",
};

/** "owner/name" on GitHub. */
export const repoPath = (info: GitRepoInfo): string => `${info.owner || info.upstreamOwner}/${info.repo || info.upstreamRepo}`;
