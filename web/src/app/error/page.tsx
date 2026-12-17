import { TriangleAlert } from "lucide-react";
import StatusScreen from "@/components/shared/StatusScreen";

export default function ErrorPage() {
  return (
    <StatusScreen
      icon={<TriangleAlert className="size-6" />}
      title="Something went wrong"
      body="Please go back and try again. If it keeps happening, use Report a problem at the bottom of the page."
    />
  );
}
