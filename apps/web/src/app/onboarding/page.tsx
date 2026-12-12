"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { createClient } from "@/lib/supabase/client";
export default function OnboardingPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!isLoaded || !isSignedIn) { setError("Sign in before setting up your workspace."); return; }
    if (displayName.trim().length < 2 || workspaceName.trim().length < 2) { setError("Both names must contain at least 2 characters."); return; }
    setBusy(true);
    try {
      const { error: invokeError } = await createClient(getToken).functions.invoke("bootstrap-owner", {
        body: { displayName: displayName.trim(), workspaceName: workspaceName.trim() },
      });
      if (invokeError) throw invokeError;
      router.replace("/dashboard"); router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Owner setup failed. Please try again.");
    } finally { setBusy(false); }
  }
  return <main className="flex min-h-screen items-center justify-center bg-[#f4f7fa] px-5 py-12 text-[#142b40]">
    <section className="w-full max-w-lg rounded-3xl border border-[#e1e8ef] bg-white p-8 shadow-sm">
      <p className="mb-2 text-[10px] font-black tracking-[.2em] text-[#52718e]">FIRST-TIME SETUP</p>
      <h1 className="text-3xl font-extrabold tracking-tight">Set up your workspace.</h1>
      <p className="mt-3 text-sm leading-6 text-[#68798a]">This creates the first owner workspace for the private Truck Desk pilot.</p>
      <form onSubmit={submit} className="mt-7 space-y-4">
        <label className="block text-[10px] font-black tracking-widest text-[#526579]">YOUR NAME
          <input required minLength={2} maxLength={120} value={displayName} onChange={e => setDisplayName(e.target.value)} className="mt-2 h-12 w-full rounded-xl border border-[#dce4eb] px-4 text-sm font-normal outline-none focus:border-[#527da3]" placeholder="Owner name" />
        </label>
        <label className="block text-[10px] font-black tracking-widest text-[#526579]">BUSINESS / FLEET NAME
          <input required minLength={2} maxLength={120} value={workspaceName} onChange={e => setWorkspaceName(e.target.value)} className="mt-2 h-12 w-full rounded-xl border border-[#dce4eb] px-4 text-sm font-normal outline-none focus:border-[#527da3]" placeholder="e.g. Sharma Transport" />
        </label>
        {error && <p role="alert" className="rounded-lg bg-[#feeceb] p-3 text-xs text-[#b42318]">{error}</p>}
        <button disabled={busy} className="h-12 w-full rounded-xl bg-[#173b5e] text-sm font-extrabold text-white disabled:opacity-60">{busy ? "Creating workspace…" : "Create owner workspace"}</button>
      </form>
      <p className="mt-5 text-center text-[11px] leading-5 text-[#8794a2]">Only the configured pilot owner email can complete this step. Owner access is assigned by the server, not the browser.</p>
    </section>
  </main>;
}
