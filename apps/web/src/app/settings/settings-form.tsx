"use client";

import { useState, useTransition } from "react";
import { CURRENCY_LABELS, SUPPORTED_CURRENCIES, type CurrencyCode, type ThemePreference } from "@truck-desk/domain";
import { savePreferences } from "./actions";
import { useThemePreference } from "@/components/theme-provider";

export function SettingsForm({ initialTheme, initialDisplayCurrency, initialBusinessCurrency }: {
  initialTheme: ThemePreference; initialDisplayCurrency: CurrencyCode; initialBusinessCurrency: CurrencyCode;
}) {
  const { setTheme } = useThemePreference();
  const [theme, setThemeValue] = useState(initialTheme);
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>(initialDisplayCurrency);
  const [businessCurrency, setBusinessCurrency] = useState<CurrencyCode>(initialBusinessCurrency);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    setMessage("");
    startTransition(async () => {
      const result = await savePreferences({ theme, displayCurrency, businessCurrency });
      if (result.ok) {
        setTheme(theme);
        setMessage("Preferences saved.");
      } else setMessage(result.error || "Could not save preferences.");
    });
  }

  return <div className="space-y-6">
    <section className="rounded-2xl border border-[var(--td-line)] bg-[var(--td-surface)] p-5 sm:p-6">
      <h2 className="text-base font-extrabold">Appearance</h2>
      <p className="mt-1 text-sm text-[var(--td-muted)]">Choose how Truck Desk looks on this device and your other signed-in devices.</p>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {(["light", "dark", "system"] as const).map((choice) => <button key={choice} type="button" onClick={() => setThemeValue(choice)} className={"rounded-xl border px-3 py-3 text-sm font-bold capitalize " + (theme === choice ? "border-[#315f91] bg-[#eaf1f8] text-[#244c75]" : "border-[var(--td-line)] text-[var(--td-text)]")}>{choice}</button>)}
      </div>
    </section>
    <section className="rounded-2xl border border-[var(--td-line)] bg-[var(--td-surface)] p-5 sm:p-6">
      <h2 className="text-base font-extrabold">Currency preferences</h2>
      <p className="mt-1 text-sm text-[var(--td-muted)]">Choose your preferred appearance and the default denomination for new trips. Each trip can use a different currency.</p>
      <label className="mt-5 block text-sm font-bold">Personal display preference (not used for conversion)
        <select value={displayCurrency} onChange={(event) => setDisplayCurrency(event.target.value as CurrencyCode)} className="mt-2 block h-11 w-full rounded-xl border border-[var(--td-line)] bg-[var(--td-input)] px-3 text-sm">
          {SUPPORTED_CURRENCIES.map((currency) => <option key={currency} value={currency}>{CURRENCY_LABELS[currency]}</option>)}
        </select>
      </label>
      <label className="mt-4 block text-sm font-bold">Default currency for new trips
        <select value={businessCurrency} onChange={(event) => setBusinessCurrency(event.target.value as CurrencyCode)} className="mt-2 block h-11 w-full rounded-xl border border-[var(--td-line)] bg-[var(--td-input)] px-3 text-sm">
          {SUPPORTED_CURRENCIES.map((currency) => <option key={currency} value={currency}>{CURRENCY_LABELS[currency]}</option>)}
        </select>
      </label>
      <p className="mt-4 rounded-xl bg-[var(--td-subtle)] p-3 text-xs leading-5 text-[var(--td-muted)]">Each trip stores its own currency. Collections, expenses and driver settlement entries inherit that trip currency. Truck Desk never converts currencies or adds amounts in different currencies together. Existing trips remain INR.</p>
    </section>
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={pending} onClick={submit} className="min-h-11 rounded-xl bg-[#244c75] px-5 text-sm font-extrabold text-white disabled:opacity-60">{pending ? "Saving…" : "Save preferences"}</button>
      {message ? <p role="status" className="text-sm text-[var(--td-muted)]">{message}</p> : null}
    </div>
  </div>;
}
