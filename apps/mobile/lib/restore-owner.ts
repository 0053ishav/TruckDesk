import { getSupabaseClient } from "@/lib/supabase";
/**
 * RLS compares the signed-in Clerk subject directly with workspace membership.
 * The workspace ID is never read from the import file.
 */
export async function verifyCurrentOwnerWorkspace(expectedWorkspaceId: string): Promise<void> {
  if (!expectedWorkspaceId) throw new Error("A verified owner workspace is required before restoring records.");
  const { data, error } = await getSupabaseClient().from("workspace_members")
    .select("workspace_id, role").eq("workspace_id", expectedWorkspaceId).eq("role", "owner").maybeSingle();
  if (error) throw new Error("Could not verify owner access to the active workspace. Restore was not started.");
  if (!data || data.role !== "owner") throw new Error("Only the verified workspace owner can restore business records.");
}
