import { redirect } from "next/navigation";
import { matchesHref } from "@/lib/jobs-list";

/** Old address of the Matches tab. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(matchesHref(await searchParams));
}
