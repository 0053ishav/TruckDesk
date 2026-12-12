import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { connection } from "next/server";


export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  await connection();
  const { userId } = await auth();

  if (!userId) {
    redirect("/login?redirect_url=%2Fonboarding");
  }

  return children;
}
