import { LiveActivityProvider } from "@/components/activity/LiveActivity";
import type { Metadata, Viewport } from "next";
import { Figtree, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar"; // Import the Navbar component
import AppMain from "@/components/phone/AppMain";
import PhoneTabBar from "@/components/phone/PhoneTabBar";
import Footer from "@/components/Footer";
import UpdateNotifier from "@/components/UpdateNotifier";
import SchemaUpdateBanner from "@/components/SchemaUpdateBanner";
import { PhonePairingBanner } from "@/components/phone/PhonePairingBanner";
import { RealtimeJobsProvider } from "@/components/providers/RealtimeJobsProvider";
import RealtimeUpdateToast from "@/components/realtime/RealtimeUpdateToast";
import { PassReasonProvider } from "@/components/jobs/pass/PassReasonDialog";
import { ConfirmDialogProvider } from "@/components/ui/confirm-dialog";
import { CoverLetterProvider } from "@/components/cover-letter/CoverLetterProvider";
import { Toaster } from "@/components/ui/sonner";
import { DemoProvider } from "@/components/demo/DemoProvider";
import { DemoBanner } from "@/components/demo/DemoBanner";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { AppearanceSync } from "@/components/providers/AppearanceSync";
import { DesktopThemeReporter } from "@/components/desktop/DesktopThemeReporter";
import { DEFAULT_PALETTE } from "@/lib/theme/palettes";
import { appearanceInitScript } from "@/lib/theme/appearance";
import { getSavedAppearance } from "@/lib/theme/appearance-server";
import { STORAGE_MIGRATION_SCRIPT } from "@/lib/storage-migration";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { readEnvFiles } from "@/lib/env";
import { getDbMode } from "@/lib/db/mode";
import { migrateLegacyEnvIfNeeded } from "@/lib/paths";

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
  title: APP_NAME,
  applicationName: APP_NAME,
  description: `${APP_NAME}: ${APP_TAGLINE.toLowerCase()}. Finds jobs, scores how well they fit, tailors your resume and tracks your applications.`,
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  try {
    migrateLegacyEnvIfNeeded();
  } catch {
    // Non-fatal
  }
  const savedAppearance = await getSavedAppearance();
  const diskEnv = readEnvFiles();
  const runtimeConfig = {
    supabaseUrl:
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      diskEnv.NEXT_PUBLIC_SUPABASE_URL ||
      "",
    supabaseAnonKey:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      diskEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "",
    dbMode: getDbMode(),
  };
  const runtimeConfigScript = `window.__SHORTLISTED_RUNTIME__=${JSON.stringify(
    runtimeConfig
  ).replace(/</g, "\\u003c")};`;

  return (
    <html lang="en" data-palette={savedAppearance.palette ?? DEFAULT_PALETTE} suppressHydrationWarning>
      <head>
        {/* Carries saved choices over from the JobTrack-era storage keys; must run first. */}
        <script dangerouslySetInnerHTML={{ __html: STORAGE_MIGRATION_SCRIPT }} />
        {/* Applies the saved color theme (and syncs light/dark mode) before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: appearanceInitScript(savedAppearance) }} />
        {/* Exposes public Supabase Realtime config for prebuilt packaged runtimes. */}
        <script dangerouslySetInnerHTML={{ __html: runtimeConfigScript }} />
      </head>
      <body
        className={`${figtree.variable} ${geistMono.variable} antialiased flex flex-col h-dvh bg-background text-foreground overflow-hidden`} // h-dvh: the part of the screen a phone's browser bars leave free
      >
        <ThemeProvider>
        <AppearanceSync initial={savedAppearance} />
        <DesktopThemeReporter />
        <ConfirmDialogProvider>
        <DemoProvider>
        <PassReasonProvider>
        <CoverLetterProvider>
          {/* Live activity: one poller + side panel, opened from the navbar pill or dashboard banner */}
          <LiveActivityProvider>
          <Navbar /> {/* Fixed at top */}
          <DemoBanner />
          <UpdateNotifier />
          <SchemaUpdateBanner />
          <PhonePairingBanner />
          <RealtimeJobsProvider>
            <RealtimeUpdateToast />
            {/* Main content area with overflow scrolling */}
            <AppMain>{children}</AppMain>
          </RealtimeJobsProvider>
          </LiveActivityProvider>
          <PhoneTabBar />
          <Footer />
          <Toaster />
        </CoverLetterProvider>
        </PassReasonProvider>
        </DemoProvider>
        </ConfirmDialogProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
