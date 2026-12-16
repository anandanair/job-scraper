"use client";

import { usePathname } from "next/navigation";

export default function Footer() {
  const pathname = usePathname();

  // Hide footer completely during setup
  if (pathname === "/setup" || pathname.startsWith("/setup/")) {
    return null;
  }

  return (
    <footer className="flex-shrink-0 border-t border-border bg-card py-2.5 text-center text-xs text-subtle-foreground">
      © {new Date().getFullYear()} JobTrack
    </footer>
  );
}
