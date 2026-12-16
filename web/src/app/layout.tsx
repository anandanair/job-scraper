import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar"; // Import the Navbar component
import Footer from "@/components/Footer";
import AppUpdateBanner from "@/components/AppUpdateBanner";
import SchemaUpdateBanner from "@/components/SchemaUpdateBanner";
import { RealtimeJobsProvider } from "@/components/providers/RealtimeJobsProvider";
import RealtimeUpdateToast from "@/components/realtime/RealtimeUpdateToast";
import { ConfirmDialogProvider } from "@/components/ui/confirm-dialog";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/providers/ThemeProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Job Application Tracker", // Updated title
  description: "Track and manage job applications scraped from LinkedIn.", // Updated description
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased flex flex-col h-screen bg-background text-foreground overflow-hidden`} // Added h-screen and overflow-hidden
      >
        <ThemeProvider>
        <ConfirmDialogProvider>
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
        </ConfirmDialogProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
