import type { Metadata } from "next";
import { Figtree, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar"; // Import the Navbar component
import Footer from "@/components/Footer";
import AppUpdateBanner from "@/components/AppUpdateBanner";
import SchemaUpdateBanner from "@/components/SchemaUpdateBanner";
import { RealtimeJobsProvider } from "@/components/providers/RealtimeJobsProvider";
import RealtimeUpdateToast from "@/components/realtime/RealtimeUpdateToast";
import { ConfirmDialogProvider } from "@/components/ui/confirm-dialog";
import { CoverLetterProvider } from "@/components/cover-letter/CoverLetterProvider";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { DEFAULT_PALETTE, PALETTE_INIT_SCRIPT } from "@/lib/theme/palettes";

// App font (mapped to Tailwind's font-sans in globals.css).
const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "JobTrack",
  applicationName: "JobTrack",
  description: "Track and manage job applications scraped from LinkedIn.",
  appleWebApp: { title: "JobTrack" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-palette={DEFAULT_PALETTE} suppressHydrationWarning>
      <head>
        {/* Applies the saved color theme before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: PALETTE_INIT_SCRIPT }} />
      </head>
      <body
        className={`${figtree.variable} ${geistMono.variable} antialiased flex flex-col h-screen bg-background text-foreground overflow-hidden`} // Added h-screen and overflow-hidden
      >
        <ThemeProvider>
        <ConfirmDialogProvider>
        <CoverLetterProvider>
          <Navbar /> {/* Fixed at top */}
          <AppUpdateBanner />
          <SchemaUpdateBanner />
          <RealtimeJobsProvider>
            <RealtimeUpdateToast />
            {/* Main content area with overflow scrolling */}
            <main className="flex-1 min-h-0 container mx-auto p-2.5 sm:p-3 overflow-auto">
              {children}
            </main>
          </RealtimeJobsProvider>
          <Footer />
          <Toaster />
        </CoverLetterProvider>
        </ConfirmDialogProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
