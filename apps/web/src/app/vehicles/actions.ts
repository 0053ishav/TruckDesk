"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type WorkspaceClient = Awaited<ReturnType<typeof createClient>>;

async function getOwnerWorkspace(supabase: WorkspaceClient) {
  const { data: membership, error } = await supabase
    .from("workspace_members")
    .select("workspace_id, role")
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();

  if (error) throw new Error("Could not verify workspace access.");
  if (!membership) throw new Error("Owner workspace not found.");
  return membership.workspace_id;
}

function requiredText(formData: FormData, key: string, label: string, max: number) {
  const value = String(formData.get(key) ?? "").trim();
  if (!value || value.length > max) throw new Error(`Enter a valid ${label} (maximum ${max} characters).`);
  return value;
}

function optionalText(formData: FormData, key: string, max: number) {
  const value = String(formData.get(key) ?? "").trim();
  if (value.length > max) throw new Error(`Keep ${key.replaceAll("_", " ")} under ${max} characters.`);
  return value || null;
}

function normalizeRegistration(value: string) {
  return value.toUpperCase().replace(/[\s-]+/g, "");
}

function messageFrom(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function createVehicle(formData: FormData) {
  let failure: string | null = null;
  try {
    const supabase = await createClient();
    const workspaceId = await getOwnerWorkspace(supabase);
    const registration = requiredText(formData, "registration_number", "registration number", 24).toUpperCase();
    const normalized = normalizeRegistration(registration);
    if (normalized.length < 4 || normalized.length > 20) throw new Error("Enter a valid vehicle registration number.");

    const { error } = await supabase.from("vehicles").insert({
      workspace_id: workspaceId,
      registration_number_display: registration,
      registration_number_normalized: normalized,
      registration_state: optionalText(formData, "registration_state", 2)?.toUpperCase() ?? null,
      vehicle_category: "heavy_commercial",
      nickname: optionalText(formData, "nickname", 80),
      notes: optionalText(formData, "notes", 500),
    });

    if (error) throw new Error(error.code === "23505"
      ? "This registration number is already in your workspace."
      : "Could not save the vehicle. Check the details and try again.");
  } catch (error) {
    failure = messageFrom(error, "Could not save the vehicle.");
  }

  if (failure) redirect(`/vehicles?error=${encodeURIComponent(failure)}`);
  revalidatePath("/");
  revalidatePath("/vehicles");
  redirect("/vehicles?notice=Vehicle%20added");
}

export async function updateVehicle(formData: FormData) {
  let failure: string | null = null;
  try {
    const supabase = await createClient();
    const workspaceId = await getOwnerWorkspace(supabase);
    const id = requiredText(formData, "vehicle_id", "vehicle", 64);
    const registration = requiredText(formData, "registration_number", "registration number", 24).toUpperCase();
    const normalized = normalizeRegistration(registration);
    if (normalized.length < 4 || normalized.length > 20) throw new Error("Enter a valid vehicle registration number.");

    const { error } = await supabase.from("vehicles").update({
      registration_number_display: registration,
      registration_number_normalized: normalized,
      registration_state: optionalText(formData, "registration_state", 2)?.toUpperCase() ?? null,
      nickname: optionalText(formData, "nickname", 80),
      notes: optionalText(formData, "notes", 500),
      updated_at: new Date().toISOString(),
    }).eq("id", id).eq("workspace_id", workspaceId).is("archived_at", null);

    if (error) throw new Error(error.code === "23505"
      ? "Another vehicle already uses this registration number."
      : "Could not update the vehicle.");
  } catch (error) {
    failure = messageFrom(error, "Could not update the vehicle.");
  }

  if (failure) redirect(`/vehicles?error=${encodeURIComponent(failure)}`);
  revalidatePath("/");
  revalidatePath("/vehicles");
  redirect("/vehicles?notice=Vehicle%20updated");
}

export async function archiveVehicle(formData: FormData) {
  let failure: string | null = null;
  try {
    const supabase = await createClient();
    const workspaceId = await getOwnerWorkspace(supabase);
    const id = requiredText(formData, "vehicle_id", "vehicle", 64);
    const now = new Date().toISOString();
    const { error } = await supabase.from("vehicles").update({
      archived_at: now,
      updated_at: now,
    }).eq("id", id).eq("workspace_id", workspaceId).is("archived_at", null);
    if (error) throw new Error("Could not archive the vehicle. Existing trip history is preserved.");
  } catch (error) {
    failure = messageFrom(error, "Could not archive the vehicle.");
  }

  if (failure) redirect(`/vehicles?error=${encodeURIComponent(failure)}`);
  revalidatePath("/");
  revalidatePath("/vehicles");
  redirect("/vehicles?notice=Vehicle%20archived");
}

export async function createDriver(formData: FormData) {
  let failure: string | null = null;
  try {
    const supabase = await createClient();
    const workspaceId = await getOwnerWorkspace(supabase);
    const name = requiredText(formData, "name", "driver name", 120);
    const phone = optionalText(formData, "phone", 30);
    const notes = optionalText(formData, "notes", 500);
    const { error } = await supabase.from("drivers").insert({
      workspace_id: workspaceId,
      name,
      phone,
      notes,
    });
    if (error) throw new Error("Could not save the driver. Check the details and try again.");
  } catch (error) {
    failure = messageFrom(error, "Could not save the driver.");
  }

  if (failure) redirect(`/vehicles?error=${encodeURIComponent(failure)}`);
  revalidatePath("/vehicles");
  redirect("/vehicles?notice=Driver%20added");
}

export async function assignDriver(formData: FormData) {
  let failure: string | null = null;
  let unchanged = false;
  try {
    const supabase = await createClient();
    const workspaceId = await getOwnerWorkspace(supabase);
    const vehicleId = requiredText(formData, "vehicle_id", "vehicle", 64);
    const driverId = requiredText(formData, "driver_id", "driver", 64);
    const today = new Date().toISOString().slice(0, 10);

    const { data: vehicle, error: vehicleError } = await supabase
      .from("vehicles").select("id").eq("id", vehicleId).eq("workspace_id", workspaceId)
      .is("archived_at", null).maybeSingle();
    if (vehicleError || !vehicle) throw new Error("Vehicle not found in this workspace.");

    const { data: driver, error: driverError } = await supabase
      .from("drivers").select("id").eq("id", driverId).eq("workspace_id", workspaceId)
      .is("archived_at", null).maybeSingle();
    if (driverError || !driver) throw new Error("Driver not found in this workspace.");

    const { data: current, error: currentError } = await supabase
      .from("vehicle_driver_assignments").select("id, driver_id, assigned_from")
      .eq("workspace_id", workspaceId).eq("vehicle_id", vehicleId).is("assigned_to", null)
      .maybeSingle();
    if (currentError) throw new Error("Could not read the current driver assignment.");
    if (current?.driver_id === driverId) {
      unchanged = true;
    } else {
      if (current) {
        const endDate = today < current.assigned_from ? current.assigned_from : today;
        const { error: closeError } = await supabase.from("vehicle_driver_assignments")
          .update({ assigned_to: endDate }).eq("id", current.id).eq("workspace_id", workspaceId);
        if (closeError) throw new Error("Could not close the previous driver assignment.");
      }

      const { error: insertError } = await supabase.from("vehicle_driver_assignments").insert({
        workspace_id: workspaceId,
        vehicle_id: vehicleId,
        driver_id: driverId,
        assigned_from: today,
      });

      if (insertError) {
        if (current) {
          await supabase.from("vehicle_driver_assignments").update({ assigned_to: null })
            .eq("id", current.id).eq("workspace_id", workspaceId);
        }
        throw new Error("Could not assign this driver. The previous assignment was restored.");
      }
    }
  } catch (error) {
    failure = messageFrom(error, "Could not assign the driver.");
  }

  if (failure) redirect(`/vehicles?error=${encodeURIComponent(failure)}`);
  revalidatePath("/vehicles");
  revalidatePath("/");
  redirect(unchanged ? "/vehicles?notice=Driver%20already%20assigned" : "/vehicles?notice=Driver%20assigned");
}
