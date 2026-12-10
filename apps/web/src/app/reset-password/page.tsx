"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 8) { setError("Use at least 8 characters."); return; }
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      const { error: updateError } = await createClient().auth.updateUser({ password });
      if (updateError) throw updateError;
      router.replace("/");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f7fa] px-5 py-12 text-[#142b40]">
      <section className="w-full max-w-md rounded-3xl border border-[#e1e8ef] bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-extrabold">Choose a new password.</h1>
        <p className="mt-3 text-sm leading-6 text-[#68798a]">Use at least 8 characters and keep it unique to Truck Desk.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-12 w-full rounded-xl border border-[#dce4eb] px-4 text-sm outline-none focus:border-[#527da3]" placeholder="New password" />
          <input required minLength={8} type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="h-12 w-full rounded-xl border border-[#dce4eb] px-4 text-sm outline-none focus:border-[#527da3]" placeholder="Confirm new password" />
          {error && <p role="alert" className="rounded-lg bg-[#feeceb] p-3 text-xs text-[#b42318]">{error}</p>}
          <button disabled={busy} className="h-12 w-full rounded-xl bg-[#173b5e] text-sm font-extrabold text-white disabled:opacity-60">{busy ? "Updating…" : "Update password"}</button>
        </form>
      </section>
    </main>
  );
}
