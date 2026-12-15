/**
 * Stable, non-reversible local database partition key.
 *
 * Include every authentication and cloud-environment boundary so the same
 * Clerk user cannot accidentally share a local database between dev/preview/
 * production or between different Clerk/Supabase installations.
 */
function hashScope(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

export function getAccountDatabaseName(
  userId: string | null,
  appVariant: string,
  supabaseUrl: string,
  clerkPublishableKey: string,
): string {
  const identity = userId?.trim() || 'signed-out';
  const scope = [appVariant, supabaseUrl.trim().toLowerCase(), clerkPublishableKey.trim(), identity].join('\u0000');
  return `truck-desk-${hashScope(scope)}.db`;
}
