import type { Metadata } from "next";
import { Suspense } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { AccountThemeSync } from "@/components/account-theme-sync";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: {
    default: "Truck Desk | Transport operations, in one place",
    template: "%s | Truck Desk",
  },
  description: "Organize trucks, drivers, trips, freight collections, expenses and driver settlements with Truck Desk.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

  return (
    <html lang="en" data-scroll-behavior="smooth" className={geistSans.variable + " " + geistMono.variable + " h-full antialiased"}>
      <body className="min-h-full flex flex-col">
        {publishableKey ? (
          <ClerkProvider publishableKey={publishableKey}><ThemeProvider><Suspense fallback={null}><AccountThemeSync /></Suspense>{children}</ThemeProvider></ClerkProvider>
        ) : <ThemeProvider>{children}</ThemeProvider>}
      </body>
    </html>
  );
}
