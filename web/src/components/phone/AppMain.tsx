"use client";

import { usePathname } from "next/navigation";
import { isPhoneFullScreen } from "@/lib/phone-nav";

/** The page area between the header and the bottom bar. Full-screen phone pages bring their own padding. */
export default function AppMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <main
      className={`flex-1 min-h-0 container mx-auto p-2.5 sm:p-3 overflow-auto ${
        isPhoneFullScreen(pathname) ? "max-md:max-w-none max-md:p-0" : ""
      }`}
    >
      {children}
    </main>
  );
}
