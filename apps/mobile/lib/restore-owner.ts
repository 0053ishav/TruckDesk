import { getSupabaseClient } from '@/lib/supabase';

/**
 * Re-check ownership with Supabase immediately before a destructive local
 * restore. The workspace ID is never read from the import file.
 */
export async function verifyCurrentOwnerWorkspace(expectedWorkspaceId: string): Promise<void> {
  if (!expectedWorkspaceId) {
    throw new Error('A verified owner workspace is required before restoring records.');
  }

  const supabase = getSupabaseClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error('Sign in again before restoring business records.');
  }

  const { data, error } = await supabase
    .from('workspace_members')
    .select('workspace_id, role')
    .eq('user_id', user.id)
    .eq('workspace_id', expectedWorkspaceId)
    .eq('role', 'owner')
    .maybeSingle();

  if (error) {
    throw new Error('Could not verify owner access to the active workspace. Restore was not started.');
  }
  if (!data || data.role !== 'owner') {
    throw new Error('Only the verified workspace owner can restore business records.');
  }
}
