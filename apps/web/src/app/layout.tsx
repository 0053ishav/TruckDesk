import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
export const metadata: Metadata = {
  title: "Truck Desk",
  description: "Transport operations and vehicle management for owner-operated fleets.",
};
export default function RootLayout({ children }: LayoutProps<"/">) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  return <html lang="en" className={geistSans.variable + " " + geistMono.variable + " h-full antialiased"}>
    <body className="min-h-full flex flex-col">
      {publishableKey
        ? <ClerkProvider publishableKey={publishableKey}>{children}</ClerkProvider>
        : <main className="m-auto max-w-xl p-8 text-center text-sm text-slate-700">Configure NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and the Supabase public environment variables to run Truck Desk.</main>}
    </body>
  </html>;
}
