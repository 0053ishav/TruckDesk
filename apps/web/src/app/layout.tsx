import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Geist, Geist_Mono } from "next/font/google";
import { auth } from "@clerk/nextjs/server";
import { createClient } from "@/lib/supabase/server";
import { ThemeProvider } from "@/components/theme-provider";
import type { ThemePreference } from "@truck-desk/domain";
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

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  let initialTheme: ThemePreference = "system";
  if (publishableKey && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    try {
      const { userId } = await auth();
      if (userId) {
        const supabase = await createClient();
        const { data } = await supabase.from("profiles").select("theme_preference").eq("id", userId).maybeSingle();
        if (data?.theme_preference === "light" || data?.theme_preference === "dark" || data?.theme_preference === "system") initialTheme = data.theme_preference;
      }
    } catch { /* Keep public pages available if preference loading is unavailable. */ }
  }

  return (
    <html lang="en" className={geistSans.variable + " " + geistMono.variable + " h-full antialiased"}>
      <body className="min-h-full flex flex-col">
        {publishableKey ? (
          <ClerkProvider publishableKey={publishableKey}><ThemeProvider initialTheme={initialTheme}>{children}</ThemeProvider></ClerkProvider>
        ) : <ThemeProvider initialTheme={initialTheme}>{children}</ThemeProvider>}
      </body>
    </html>
  );
}
