import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";


export const instant = false;

export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  const { userId } = await auth();

  if (!userId) {
    redirect("/login?redirect_url=%2Fonboarding");
  }

  return children;
}
