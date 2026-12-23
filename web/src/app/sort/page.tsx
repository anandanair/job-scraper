import { getHomeSprintData } from "@/lib/supabase/queries";
import SortScreen from "@/components/phone/sort/SortScreen";

export const dynamic = "force-dynamic";

/** New matches one card at a time (made for phones; computers sort on Home). */
export default async function SortPage() {
  const { triageJobs, habitState } = await getHomeSprintData();
  return <SortScreen initialJobs={triageJobs} initialHabitState={habitState} />;
}
