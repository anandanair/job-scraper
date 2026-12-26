import { redirect } from "next/navigation";
import { listHref } from "@/lib/jobs-list";

/** Old address of the Matches tab. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(listHref("matches", await searchParams));
}
