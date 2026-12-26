import { redirect } from "next/navigation";
import { listHref } from "@/lib/jobs-list";

/** Old address of the New tab, now Matches with the newest first. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(listHref("matches", { sort: "newest", ...(await searchParams) }));
}
