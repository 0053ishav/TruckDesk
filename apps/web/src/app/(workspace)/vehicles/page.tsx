import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { SignOutButton } from "@/components/sign-out-button";
import { archiveVehicle, assignDriver, createDriver, createVehicle, updateVehicle } from "./actions";
import { ConfirmForm } from "@/components/forms/confirm-form";


type PageProps = { searchParams: Promise<{ notice?: string; error?: string }> };

export const instant = false;

export default async function VehiclesPage({ searchParams }: PageProps) {
  const { notice, error: actionError } = await searchParams;
  const { userId } = await auth();
  if (!userId) redirect("/login");
  const supabase = await createClient();

  const { data: membership, error: membershipError } = await supabase
    .from("workspace_members")
    .select("workspace_id, role")
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    return <main className="min-h-screen bg-[#f4f7fa] p-8 text-[#142b40]">Workspace access could not be checked. Refresh and try again.</main>;
  }
  if (!membership) redirect("/onboarding");

  const workspaceId = membership.workspace_id;
  const [vehicleResult, driverResult, assignmentResult] = await Promise.all([
    supabase.from("vehicles")
      .select("id, registration_number_display, registration_state, nickname, notes, created_at")
      .eq("workspace_id", workspaceId).is("archived_at", null)
      .order("created_at", { ascending: true }),
    supabase.from("drivers")
      .select("id, name, phone, notes")
      .eq("workspace_id", workspaceId).is("archived_at", null)
      .order("name", { ascending: true }),
    supabase.from("vehicle_driver_assignments")
      .select("vehicle_id, driver_id")
      .eq("workspace_id", workspaceId).is("assigned_to", null),
  ]);

  const loadError = vehicleResult.error || driverResult.error || assignmentResult.error;
  const vehicles = vehicleResult.data ?? [];
  const drivers = driverResult.data ?? [];
  const assignments = assignmentResult.data ?? [];
  const driverById = new Map(drivers.map((driver) => [driver.id, driver]));
  const assignedDriverByVehicle = new Map(
    assignments.map((assignment) => [assignment.vehicle_id, driverById.get(assignment.driver_id)]),
  );

  return (
    <main className="min-h-screen bg-[#f4f7fa] px-5 py-8 text-[#142b40] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/" className="text-[11px] font-black tracking-[.2em] text-[#52718e]">TRUCK DESK</Link>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Vehicles & drivers</h1>
            <p className="mt-2 text-sm text-[#68798a]">Manage your workspace vehicle register and driver assignments.</p>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="text-sm font-bold text-[#315f91] hover:underline">Dashboard</Link>
            <SignOutButton />
          </div>
        </header>

        {notice ? <p role="status" className="mt-6 rounded-xl border border-[#c9e5d5] bg-[#eff8f2] px-4 py-3 text-sm font-semibold text-[#236442]">{notice}</p> : null}\n        {actionError ? <p role="alert" className="mt-3 rounded-xl border border-[#f0d0c8] bg-[#fff4f1] px-4 py-3 text-sm font-semibold text-[#914a32]">{actionError}</p> : null}
        {loadError ? <p role="alert" className="mt-6 rounded-xl border border-[#f0d0c8] bg-[#fff4f1] px-4 py-3 text-sm text-[#914a32]">Some records could not be loaded. Refresh the page and try again.</p> : null}

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
          <section className="space-y-4">
            <div className="flex items-end justify-between">
              <div>
                <h2 className="text-lg font-extrabold">Your vehicles</h2>
                <p className="mt-1 text-xs text-[#7c8b9b]">{vehicles.length} active vehicle{vehicles.length === 1 ? "" : "s"}</p>
              </div>
            </div>

            {vehicles.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#cbd6e2] bg-white p-7">
                <p className="font-bold">No vehicles added yet</p>
                <p className="mt-2 text-sm leading-6 text-[#68798a]">Start with the registration number. You can add a driver and assign them after saving the vehicle.</p>
              </div>
            ) : vehicles.map((vehicle) => {
              const assignedDriver = assignedDriverByVehicle.get(vehicle.id);
              return (
                <article key={vehicle.id} className="rounded-2xl border border-[#e1e8ef] bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-black tracking-wide">{vehicle.registration_number_display}</p>
                      <p className="mt-1 text-xs text-[#7c8b9b]">{vehicle.nickname || "Heavy commercial vehicle"}{vehicle.registration_state ? ` · ${vehicle.registration_state}` : ""}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3"><span className="rounded-full bg-[#edf3f8] px-3 py-1 text-[10px] font-extrabold tracking-wide text-[#315f91]">ACTIVE</span><Link href={"/vehicles/"+vehicle.id} className="text-xs font-bold text-[#315f91] hover:underline">View details →</Link></div>
                  </div>
                  <div className="mt-4 rounded-xl bg-[#f7f9fc] p-3">
                    <p className="text-[10px] font-extrabold tracking-wider text-[#8794a2]">CURRENT DRIVER</p>
                    <p className="mt-1 text-sm font-bold">{assignedDriver?.name ?? "No driver assigned"}</p>
                    {assignedDriver?.phone ? <p className="mt-1 text-xs text-[#68798a]">{assignedDriver.phone}</p> : null}
                  </div>
                  <details className="mt-4 border-t border-[#edf0f4] pt-3">
                    <summary className="cursor-pointer text-xs font-bold text-[#315f91]">Edit vehicle details</summary>
                    <form action={updateVehicle} className="mt-4 grid gap-3 sm:grid-cols-2">
                      <input type="hidden" name="vehicle_id" value={vehicle.id} />
                      <label className="grid gap-1 text-xs font-semibold text-[#526579]">Registration number
                        <input required maxLength={24} name="registration_number" defaultValue={vehicle.registration_number_display} className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm text-[#142b40]" />
                      </label>
                      <label className="grid gap-1 text-xs font-semibold text-[#526579]">Registration state
                        <input maxLength={2} name="registration_state" defaultValue={vehicle.registration_state ?? ""} placeholder="HR" className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm uppercase text-[#142b40]" />
                      </label>
                      <label className="grid gap-1 text-xs font-semibold text-[#526579]">Nickname
                        <input maxLength={80} name="nickname" defaultValue={vehicle.nickname ?? ""} className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm text-[#142b40]" />
                      </label>
                      <label className="grid gap-1 text-xs font-semibold text-[#526579] sm:col-span-2">Notes
                        <textarea maxLength={500} name="notes" defaultValue={vehicle.notes ?? ""} rows={2} className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm text-[#142b40]" />
                      </label>
                      <button className="rounded-lg bg-[#244c75] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1c3d60]">Save changes</button>
                    </form>
                  </details>
                  <details className="mt-3 border-t border-[#edf0f4] pt-3">
                    <summary className="cursor-pointer text-xs font-bold text-[#315f91]">Assign a driver</summary>
                    {drivers.length ? (
                      <form action={assignDriver} className="mt-3 flex flex-wrap gap-2">
                        <input type="hidden" name="vehicle_id" value={vehicle.id} />
                        <select required name="driver_id" defaultValue={assignments.find((item) => item.vehicle_id === vehicle.id)?.driver_id ?? ""} className="min-w-0 flex-1 rounded-lg border border-[#dce4ec] bg-white px-3 py-2.5 text-sm">
                          <option value="" disabled>Select a driver</option>
                          {drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.name}</option>)}
                        </select>
                        <button className="rounded-lg bg-[#244c75] px-4 py-2.5 text-xs font-bold text-white">Save assignment</button>
                      </form>
                    ) : <p className="mt-3 text-xs text-[#7c8b9b]">Add a driver first, then assign them here.</p>}
                  </details>
                  <div className="mt-4 border-t border-[#edf0f4] pt-3"><ConfirmForm action={archiveVehicle} fields={{vehicle_id:vehicle.id}} label="Archive vehicle" confirmation="Archive this vehicle? It will disappear from the active register; historical trips and documents remain." className="text-xs font-bold text-[#a34c43] hover:underline"/><p className="mt-1 text-[11px] text-[#8794a2]">Archiving hides it from the active register. Existing trip history is retained.</p></div>
                </article>
              );
            })}

            <section className="rounded-2xl border border-[#e1e8ef] bg-white p-5">
              <h2 className="font-extrabold">Add a vehicle</h2>
              <p className="mt-1 text-xs text-[#7c8b9b]">Registration number is required; other details can be added later.</p>
              <form action={createVehicle} className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold text-[#526579]">Registration number *
                  <input required minLength={4} maxLength={24} name="registration_number" placeholder="HR 00 AB 1234" className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm uppercase text-[#142b40]" />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#526579]">Registration state
                  <input maxLength={2} name="registration_state" placeholder="HR" className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm uppercase text-[#142b40]" />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#526579]">Nickname
                  <input maxLength={80} name="nickname" placeholder="Optional name" className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm text-[#142b40]" />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#526579] sm:col-span-2">Notes
                  <textarea maxLength={500} name="notes" rows={2} placeholder="Optional vehicle notes" className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm text-[#142b40]" />
                </label>
                <button className="rounded-lg bg-[#244c75] px-4 py-3 text-xs font-extrabold text-white hover:bg-[#1c3d60]">Add vehicle</button>
              </form>
            </section>
          </section>

          <aside className="space-y-5">
            <section className="rounded-2xl border border-[#e1e8ef] bg-white p-5">
              <h2 className="font-extrabold">Driver register</h2>
              <p className="mt-1 text-xs text-[#7c8b9b]">Driver details are workspace records. No identity documents are collected.</p>
              <div className="mt-4 space-y-3">
                {drivers.length ? drivers.map((driver) => (
                  <div key={driver.id} className="border-b border-[#edf0f4] pb-3 last:border-0">
                    <p className="text-sm font-bold">{driver.name}</p>
                    {driver.phone ? <p className="mt-1 text-xs text-[#68798a]">{driver.phone}</p> : null}
                    {driver.notes ? <p className="mt-1 text-xs text-[#8794a2]">{driver.notes}</p> : null}
                  </div>
                )) : <p className="text-xs text-[#8794a2]">No drivers added yet.</p>}
              </div>
              <form action={createDriver} className="mt-5 grid gap-3 border-t border-[#edf0f4] pt-4">
                <label className="grid gap-1 text-xs font-semibold text-[#526579]">Driver name *
                  <input required maxLength={120} name="name" className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm text-[#142b40]" />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#526579]">Phone (optional)
                  <input maxLength={30} name="phone" inputMode="tel" className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm text-[#142b40]" />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#526579]">Notes (optional)
                  <textarea maxLength={500} name="notes" rows={2} className="rounded-lg border border-[#dce4ec] px-3 py-2.5 text-sm text-[#142b40]" />
                </label>
                <button className="rounded-lg border border-[#cbd8e5] px-4 py-3 text-xs font-extrabold text-[#315f91] hover:bg-[#f7f9fc]">Add driver</button>
              </form>
            </section>
            <p className="text-xs leading-5 text-[#8794a2]">Truck Desk stores owner-entered vehicle and driver details. It is not a government registry and does not verify vehicle ownership or driver credentials.</p>
          </aside>
        </div>
      </div>
    </main>
  );
}
