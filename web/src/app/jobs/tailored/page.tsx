import { redirect } from "next/navigation";
import { listHref } from "@/lib/jobs-list";

/** Old address of Ready to apply, now part of Interested. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(listHref("interested", await searchParams));
}
