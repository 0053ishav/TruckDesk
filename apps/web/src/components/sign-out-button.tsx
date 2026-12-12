"use client";

import { useClerk } from "@clerk/nextjs";

export function SignOutButton() {
  const { signOut } = useClerk();

  return (
    <button
      onClick={() => void signOut({ redirectUrl: "/" })}
      className="rounded-xl border border-td-line px-4 py-2 text-sm font-bold text-td-text hover:bg-td-subtle"
    >
      Sign out
    </button>
  );
}
