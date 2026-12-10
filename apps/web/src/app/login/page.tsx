"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Mode = "signin" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    if (password.length < 8) { setError("Use a password with at least 8 characters."); return; }
    setBusy(true);
    const supabase = createClient();
    try {
      if (mode === "signin") {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
        if (authError) throw authError;
        router.replace("/");
        router.refresh();
      } else {
        const emailRedirectTo = new URL("/auth/callback?next=%2Fonboarding", window.location.origin).toString();
        const { data, error: authError } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { emailRedirectTo },
        });
        if (authError) throw authError;
        if (data.session) {
          router.replace("/onboarding");
          router.refresh();
        } else {
          setMessage("Check your inbox and open the verification link. It will return you to Truck Desk.");
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendReset() {
    setError("");
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) { setError("Enter your account email first."); return; }
    setBusy(true);
    try {
      const redirectTo = new URL("/auth/callback?next=%2Freset-password", window.location.origin).toString();
      const { error: resetError } = await createClient().auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
      if (resetError) throw resetError;
      setMessage("If an account exists for that address, a password reset link has been sent.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the reset email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f7fa] px-5 py-12 text-[#142b40]">
      <section className="w-full max-w-md rounded-3xl border border-[#e1e8ef] bg-white p-7 shadow-sm sm:p-9">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#173b5e] text-lg font-black tracking-tight text-white">TD</div>
        <p className="mb-2 text-[11px] font-black tracking-[.22em] text-[#52718e]">TRUCK DESK</p>
        <h1 className="text-3xl font-extrabold tracking-tight">{mode === "signin" ? "Welcome back." : "Create your owner account."}</h1>
        <p className="mt-3 text-sm leading-6 text-[#68798a]">One place to manage your trucks, trips, money and documents.</p>

        <div className="mt-7 grid grid-cols-2 rounded-xl bg-[#e8edf2] p-1 text-sm font-bold">
          <button type="button" onClick={() => { setMode("signin"); setError(""); setMessage(""); }} className={mode === "signin" ? "rounded-lg bg-white py-2.5 text-[#173b5e]" : "rounded-lg py-2.5 text-[#68798a]"}>Sign in</button>
          <button type="button" onClick={() => { setMode("signup"); setError(""); setMessage(""); }} className={mode === "signup" ? "rounded-lg bg-white py-2.5 text-[#173b5e]" : "rounded-lg py-2.5 text-[#68798a]"}>Create account</button>
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-[10px] font-black tracking-widest text-[#526579]">EMAIL ADDRESS
            <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 h-12 w-full rounded-xl border border-[#dce4eb] bg-white px-4 text-sm font-normal text-[#142b40] outline-none focus:border-[#527da3]" placeholder="you@example.com" />
          </label>
          <label className="block text-[10px] font-black tracking-widest text-[#526579]">PASSWORD
            <input required minLength={8} type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 h-12 w-full rounded-xl border border-[#dce4eb] bg-white px-4 text-sm font-normal text-[#142b40] outline-none focus:border-[#527da3]" placeholder="At least 8 characters" />
          </label>
          {mode === "signin" ? <div className="text-right"><button type="button" onClick={sendReset} disabled={busy} className="text-xs font-bold text-[#285d88]">Forgot password?</button></div> : <p className="text-xs leading-5 text-[#718092]">The private pilot is restricted to the configured owner email. New accounts cannot access fleet data until owner setup is approved.</p>}
          {error && <p role="alert" className="rounded-lg bg-[#feeceb] p-3 text-xs text-[#b42318]">{error}</p>}
          {message && <p role="status" className="rounded-lg bg-[#e7f5ee] p-3 text-xs text-[#176044]">{message}</p>}
          <button disabled={busy} className="h-12 w-full rounded-xl bg-[#173b5e] text-sm font-extrabold text-white transition hover:bg-[#214d76] disabled:opacity-60">{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</button>
        </form>
        <p className="mt-6 text-center text-[11px] leading-5 text-[#8794a2]">Secure access for the business owner. Driver accounts are not part of this pilot.</p>
      </section>
    </main>
  );
}
