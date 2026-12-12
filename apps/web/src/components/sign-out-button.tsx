"use client";

import { useClerk } from "@clerk/nextjs";

export function SignOutButton() {
  const { signOut } = useClerk();

  return (
    <button
      onClick={() => void signOut({ redirectUrl: "/" })}
      className="rounded-xl border border-[#dce4eb] px-4 py-2 text-sm font-bold text-[#38546e] hover:bg-[#f4f7fa]"
    >
      Sign out
    </button>
  );
}
