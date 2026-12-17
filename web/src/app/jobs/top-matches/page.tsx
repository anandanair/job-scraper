import JobsBoardPage from "@/components/jobs/board/JobsBoardPage";

export const dynamic = "force-dynamic";

export default function Page({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <JobsBoardPage tab="top-matches" searchParams={searchParams} />;
}
