const IDENTITY_CONFLICT_CODE = "CLERK_EMAIL_IDENTITY_CONFLICT";

type FunctionError = Error & { context?: unknown };

export async function getSupabaseFunctionErrorMessage(
  cause: unknown,
  fallback: string,
): Promise<string> {
  const context = (cause as FunctionError | null)?.context;
  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as {
        code?: string;
        error?: string;
      };
      if (body.code === IDENTITY_CONFLICT_CODE && body.error) return body.error;
      if (typeof body.error === "string" && body.error.trim()) return body.error;
    } catch {
      // Fall through to the SDK error message when the response is not JSON.
    }
  }
  return cause instanceof Error && cause.message ? cause.message : fallback;
}
