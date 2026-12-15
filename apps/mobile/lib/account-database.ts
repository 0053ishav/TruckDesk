/**
 * Stable, opaque local database partition key.
 *
 * Include every authentication and cloud-environment boundary so the same
 * Clerk user cannot accidentally share a local database between dev/preview/
 * production or between different Clerk/Supabase installations.
 */
function hash64(value: string, offset: bigint): string {
  let hash = offset;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

function hashScope(value: string): string {
  return hash64(value, 0xcbf29ce484222325n) + hash64(value, 0x84222325cbf29ce4n);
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
