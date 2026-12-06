import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar"; // Import the Navbar component
import Footer from "@/components/Footer";
import AppUpdateBanner from "@/components/AppUpdateBanner";
import SchemaUpdateBanner from "@/components/SchemaUpdateBanner";
import { RealtimeJobsProvider } from "@/components/providers/RealtimeJobsProvider";
import RealtimeUpdateBanner from "@/components/realtime/RealtimeUpdateBanner";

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
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased flex flex-col h-screen bg-gray-50 overflow-hidden`} // Added h-screen and overflow-hidden
      >
        <Navbar /> {/* Fixed at top */}
        <AppUpdateBanner />
        <SchemaUpdateBanner />
        <RealtimeJobsProvider>
          <RealtimeUpdateBanner />
          {/* Main content area with overflow scrolling */}
          <main className="flex-grow container mx-auto p-4 overflow-auto">
            {children}
          </main>
        </RealtimeJobsProvider>
        <Footer />
      </body>
    </html>
  );
}
