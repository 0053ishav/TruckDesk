"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }
  return <button onClick={signOut} className="rounded-xl border border-[#dce4eb] px-4 py-2 text-sm font-bold text-[#38546e] hover:bg-[#f4f7fa]">Sign out</button>;
}
