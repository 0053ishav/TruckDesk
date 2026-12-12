import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "@/components/sign-out-button";
import { formatMoney, type CurrencyCode } from "@truck-desk/domain";


function money(minorUnits: number, currency: CurrencyCode = "INR") {
  return formatMoney(minorUnits, currency);
}

function moneyByCurrency(totals: Map<string, number>) {
  const entries = [...totals.entries()].filter(([, amount]) => amount !== 0);
  return entries.length ? entries.map(([currency, amount]) => money(amount, currency as CurrencyCode)).join(" · ") : money(0, "INR");
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value.slice(0, 10) + "T00:00:00"));
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <article className="min-w-0 rounded-2xl border border-[var(--td-line)] bg-[var(--td-surface)] p-4 sm:p-5">
      <p className="text-xs font-bold text-[var(--td-muted)]">{label}</p>
      <p className="mt-3 truncate text-xl font-black tracking-tight text-[var(--td-text)] sm:text-2xl">{value}</p>
      <p className="mt-2 text-[11px] text-[var(--td-muted)]">{note}</p>
    </article>
  );
}

export default async function DashboardPage() {
  await connection();
  const { userId } = await auth();
  if (!userId) redirect("/login?redirect_url=%2Fdashboard");

  const supabase = await createClient();
  const [{ data: membership, error: membershipError }, { data: profile }] = await Promise.all([
    supabase.from("workspace_members").select("workspace_id").eq("user_id", userId).eq("role", "owner").limit(1).maybeSingle(),
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
  ]);

  if (membershipError) {
    return <main className="min-h-screen bg-[#f4f6f9] p-6 text-[#172b45]"><section className="mx-auto mt-16 max-w-xl rounded-2xl border border-[#e5eaf0] bg-white p-7"><h1 className="text-xl font-extrabold">Dashboard unavailable</h1><p className="mt-2 text-sm text-[#718096]">We could not verify your workspace. Refresh and try again.</p></section></main>;
  }
  if (!membership) redirect("/onboarding");

  const workspaceId = membership.workspace_id;
  const [vehiclesResult, driversResult, assignmentsResult, tripsResult, collectionsResult, expensesResult] = await Promise.all([
    supabase.from("vehicles").select("id, registration_number_display, nickname").eq("workspace_id", workspaceId).is("archived_at", null).order("created_at", { ascending: true }),
    supabase.from("drivers").select("id, name").eq("workspace_id", workspaceId).is("archived_at", null),
    supabase.from("vehicle_driver_assignments").select("vehicle_id, driver_id").eq("workspace_id", workspaceId).is("assigned_to", null),
    supabase.from("trips").select("id, origin, destination, start_date, status, agreed_freight_paise, currency_code, vehicle_id, driver_id").eq("workspace_id", workspaceId).order("start_date", { ascending: false }),
    supabase.from("trip_collections").select("trip_id, amount_paise, collection_date").eq("workspace_id", workspaceId).is("voided_at", null),
    supabase.from("expenses").select("id, category, amount_paise, expense_date, trip_id, notes").eq("workspace_id", workspaceId).not("trip_id", "is", null).is("voided_at", null).order("expense_date", { ascending: false }),
  ]);

  const vehicles = vehiclesResult.data ?? [];
  const drivers = driversResult.data ?? [];
  const assignments = assignmentsResult.data ?? [];
  const trips = tripsResult.data ?? [];
  const collections = collectionsResult.data ?? [];
  const expenses = expensesResult.data ?? [];
  const vehicle = vehicles[0];
  const assignment = vehicle ? assignments.find((item) => item.vehicle_id === vehicle.id) : undefined;
  const driver = assignment ? drivers.find((item) => item.id === assignment.driver_id) : undefined;
  const activeTrip = trips.find((trip) => trip.status === "in_progress");
  const collectedByTrip = new Map<string, number>();
  for (const collection of collections) collectedByTrip.set(collection.trip_id, (collectedByTrip.get(collection.trip_id) ?? 0) + collection.amount_paise);
  const currencyByTrip = new Map(trips.map((trip) => [trip.id, trip.currency_code || "INR"]));
  const freightByCurrency = new Map<string, number>();
  const outstandingByCurrency = new Map<string, number>();
  const expensesByCurrency = new Map<string, number>();
  for (const trip of trips) {
    const currency = currencyByTrip.get(trip.id) ?? "INR";
    freightByCurrency.set(currency, (freightByCurrency.get(currency) ?? 0) + trip.agreed_freight_paise);
    outstandingByCurrency.set(currency, (outstandingByCurrency.get(currency) ?? 0) + Math.max(0, trip.agreed_freight_paise - (collectedByTrip.get(trip.id) ?? 0)));
  }
  for (const expense of expenses) {
    if (!expense.trip_id) continue;
    const currency = currencyByTrip.get(expense.trip_id) ?? "INR";
    expensesByCurrency.set(currency, (expensesByCurrency.get(currency) ?? 0) + expense.amount_paise);
  }

  const activity = [
    ...trips.map((trip) => ({ id: "trip-" + trip.id, title: trip.status === "completed" ? "Trip completed" : "Trip recorded", description: trip.origin + " → " + trip.destination, date: trip.start_date, amount: trip.agreed_freight_paise, currencyCode: trip.currency_code || "INR", kind: "trip" })),
    ...collections.map((item, index) => ({ id: "collection-" + index + "-" + item.trip_id, title: "Freight collection", description: "Payment received against a trip", date: item.collection_date, amount: item.amount_paise, currencyCode: currencyByTrip.get(item.trip_id) ?? "INR", kind: "collection" })),
    ...expenses.filter((item) => item.trip_id !== null).map((item) => ({ id: "expense-" + item.id, title: "Expense recorded · " + item.category, description: item.notes || "Trip operating expense", date: item.expense_date, amount: item.amount_paise, currencyCode: currencyByTrip.get(item.trip_id!) ?? "INR", kind: "expense" })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  return (
    <main className="min-h-screen bg-[var(--td-page)] px-4 py-6 text-[var(--td-text)] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex items-center justify-between">
          <div><p className="text-sm font-black tracking-[.16em] text-[var(--td-text)]">TRUCK DESK</p><p className="mt-1 text-[10px] font-extrabold tracking-[.16em] text-[var(--td-muted)]">OWNER WORKSPACE</p></div>
          <div className="flex items-center gap-3"><Link href="/settings" className="rounded-lg border border-[#e5eaf0] bg-white px-3 py-2 text-xs font-bold text-[#53697d] hover:border-[#b8c8da]">Settings</Link><span className="hidden text-sm font-semibold text-[#718096] sm:inline">{profile?.display_name || "Owner"}</span><div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--td-subtle)] text-xs font-black text-[#263d5a]">TD</div><SignOutButton /></div>
        </header>

        <section className="space-y-1"><h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Your business, at a glance.</h1><p className="text-sm leading-6 text-[#718096]">A clear view of your truck, trips and recorded money movements.</p></section>

        <section className="rounded-2xl bg-[#172b45] p-5 text-white shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-4"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#29415f] text-2xl">🚚</div><span className={"rounded-full px-3 py-1.5 text-[9px] font-extrabold tracking-[.1em] " + (vehicle ? "bg-[#244d45] text-[#d7f0e4]" : "bg-[#29415f] text-[#d9e2ef]")}>{vehicle ? "PROFILE SAVED" : "SETUP PENDING"}</span></div>
          <h2 className="mt-4 text-xl font-extrabold">{vehicle ? (vehicle.nickname || vehicle.registration_number_display) : "Let's set up your truck"}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#c2cddb]">{vehicle ? "Truck " + vehicle.registration_number_display + " · Driver " + (driver?.name || "Not assigned") : "Add your truck and assigned driver's details to get your workspace ready."}</p>
          <Link href="/vehicles" className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-white px-4 text-xs font-extrabold text-[#203c5c] hover:bg-[#edf2f7]">{vehicle ? "Edit truck & driver" : "Open truck profile"} <span className="ml-2">→</span></Link>
        </section>

        <section className="space-y-3"><div className="flex items-end justify-between"><h2 className="text-base font-extrabold">Business overview</h2><span className="text-[10px] font-semibold text-[var(--td-muted)]">Recorded figures only · All time</span></div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Metric label="Trips recorded" value={String(trips.length)} note="All saved trips" />
            <Metric label="Agreed freight" value={moneyByCurrency(freightByCurrency)} note="Total agreed across trips" />
            <Metric label="Outstanding freight" value={moneyByCurrency(outstandingByCurrency)} note="Still to collect" />
            <Metric label="Expenses recorded" value={moneyByCurrency(expensesByCurrency)} note="Trip expenses only" />
          </div>
        </section>

        <section className="space-y-3"><div className="flex items-end justify-between"><h2 className="text-base font-extrabold">Current trip</h2><span className="text-[10px] font-semibold text-[#8a97a8]">Saved trip status</span></div>
          {activeTrip ? <article className="rounded-2xl border border-[var(--td-line)] bg-[var(--td-surface)] p-5"><div className="flex items-center justify-between gap-3"><span className="rounded-full bg-[#eaf4ee] px-3 py-1 text-[9px] font-extrabold tracking-wider text-[#26724e]">IN PROGRESS</span><span className="text-xs text-[#8794a5]">{dateLabel(activeTrip.start_date)}</span></div><h3 className="mt-4 text-lg font-extrabold">{activeTrip.origin} <span className="text-[#9aa7b5]">→</span> {activeTrip.destination}</h3><div className="mt-5 grid grid-cols-3 gap-3 border-t border-[#edf0f4] pt-4"><div><p className="text-[9px] font-extrabold text-[#8290a3]">AGREED FREIGHT</p><p className="mt-1 text-sm font-extrabold">{money(activeTrip.agreed_freight_paise, (activeTrip.currency_code || "INR") as CurrencyCode)}</p></div><div><p className="text-[9px] font-extrabold text-[#8290a3]">COLLECTED</p><p className="mt-1 text-sm font-extrabold">{money(collectedByTrip.get(activeTrip.id) ?? 0, (activeTrip.currency_code || "INR") as CurrencyCode)}</p></div><div><p className="text-[9px] font-extrabold text-[#8290a3]">TO COLLECT</p><p className="mt-1 text-sm font-extrabold text-[#b77928]">{money(Math.max(0, activeTrip.agreed_freight_paise - (collectedByTrip.get(activeTrip.id) ?? 0)), (activeTrip.currency_code || "INR") as CurrencyCode)}</p></div></div></article> : <div className="rounded-2xl border border-dashed border-[#d5dde7] bg-white p-5"><p className="font-bold">No active trip</p><p className="mt-1 text-sm text-[#718096]">Create a trip in the Truck Desk mobile app to see its route and freight position here.</p></div>}
        </section>

        <section className="space-y-3"><div className="flex items-end justify-between"><h2 className="text-base font-extrabold">Recent activity</h2><span className="text-[10px] font-semibold text-[#8a97a8]">Latest saved entries</span></div>
          {activity.length ? <div className="divide-y divide-[var(--td-line)] rounded-2xl border border-[#e8edf3] bg-white px-4">{activity.map((item) => <div key={item.id} className="flex items-center gap-3 py-4"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--td-subtle)] text-lg">{item.kind === "trip" ? "🛣️" : item.kind === "collection" ? "₹" : "↗"}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{item.title}</p><p className="truncate text-xs text-[#8794a5]">{item.description}</p>{item.date ? <p className="mt-1 text-[10px] text-[#9aa5b2]">{dateLabel(item.date)}</p> : null}</div><p className="shrink-0 text-xs font-extrabold">{money(item.amount, item.currencyCode as CurrencyCode)}</p></div>)}</div> : <div className="rounded-2xl border border-dashed border-[#d5dde7] bg-white p-5"><p className="font-bold">Nothing recorded yet</p><p className="mt-1 text-sm text-[#718096]">Trips, collections and expenses will appear here as they are saved and synced.</p></div>}
        </section>

        <section className="grid gap-3 sm:grid-cols-2"><Link href="/vehicles" className="rounded-2xl border border-[#e8edf3] bg-white p-4 hover:border-[#b8c8da]"><p className="text-sm font-extrabold">Truck & driver profile <span className="float-right">→</span></p><p className="mt-1 text-xs text-[#8794a5]">Manage your vehicle register and driver assignments.</p></Link><div className="rounded-2xl border border-[#e8edf3] bg-white p-4"><p className="text-sm font-extrabold">Trips & expenses</p><p className="mt-1 text-xs text-[#8794a5]">Record and manage these in the Truck Desk Android app.</p></div></section>
        <p className="pb-3 text-center text-[10px] leading-5 text-[#9aa5b2]">Recorded operational figures only. This is not audited profit or live vehicle tracking.</p>
      </div>
    </main>
  );
}
