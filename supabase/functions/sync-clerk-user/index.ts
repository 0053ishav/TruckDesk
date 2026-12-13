import { withSupabase } from "@supabase/server";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@^5";

const CLERK_ISSUER = "https://select-vervet-1205.clerk.accounts.dev";
const CLERK_JWKS = createRemoteJWKSet(new URL(CLERK_ISSUER + "/.well-known/jwks.json"));
const IDENTITY_CONFLICT_CODE = "CLERK_EMAIL_IDENTITY_CONFLICT";

type ClerkUser = {
  primary_email_address_id?: string | null;
  email_addresses?: Array<{ id: string; email_address: string; verification?: { status?: string } }>;
  first_name?: string | null;
  last_name?: string | null;
};

class IdentityError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status });
}

async function requireClerkUser(request: Request): Promise<string> {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) throw new IdentityError("A signed-in Clerk session is required.", 401);

  try {
    const { payload } = await jwtVerify(token, CLERK_JWKS, {
      issuer: CLERK_ISSUER,
      algorithms: ["RS256"],
    });
    if (
      payload.role !== "authenticated" ||
      typeof payload.sub !== "string" ||
      !payload.sub.startsWith("user_")
    ) {
      throw new IdentityError("A valid signed-in Clerk session is required.", 401);
    }
    return payload.sub;
  } catch (error) {
    if (error instanceof IdentityError) throw error;
    console.error("Clerk session JWT verification failed:", error instanceof Error ? error.message : "Unknown JWT verification error");
    throw new IdentityError("Your sign-in session could not be verified. Please sign in again.", 401);
  }
}

async function getVerifiedClerkIdentity(clerkUserId: string) {
  const secret = Deno.env.get("CLERK_SECRET_KEY_DEVELOPMENT");
  if (!secret) {
    console.error("Missing Clerk environment secret: CLERK_SECRET_KEY_DEVELOPMENT");
    throw new IdentityError("Clerk server configuration is missing.", 503);
  }

  const response = await fetch(
    "https://api.clerk.com/v1/users/" + encodeURIComponent(clerkUserId),
    { headers: { Authorization: "Bearer " + secret } },
  );
  if (!response.ok) {
    console.error("Clerk Backend API rejected identity lookup:", response.status);
    throw new IdentityError("Could not verify the Clerk account.", 401);
  }

  const user = await response.json() as ClerkUser;
  const primary = user.email_addresses?.find(item => item.id === user.primary_email_address_id);
  if (!primary || primary.verification?.status !== "verified") {
    throw new IdentityError("Verify your primary email address before using Truck Desk.", 403);
  }

  return {
    email: primary.email_address,
    displayName: [user.first_name, user.last_name].filter(Boolean).join(" ").trim() || null,
  };
}

export default {
  fetch: withSupabase({ auth: "none" }, async (request, context) => {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

    try {
      const clerkUserId = await requireClerkUser(request);
      const identity = await getVerifiedClerkIdentity(clerkUserId);
      const { data: userId, error } = await context.supabaseAdmin.rpc("ensure_clerk_profile", {
        p_clerk_user_id: clerkUserId,
        p_email: identity.email,
        p_display_name: identity.displayName,
      });

      if (error) {
        if (error.message.includes(IDENTITY_CONFLICT_CODE)) {
          return json({
            code: IDENTITY_CONFLICT_CODE,
            error: "This verified email is already linked to another Truck Desk profile. Sign in with the original account or contact support for a safe account review. No existing profile or workspace data was changed.",
          }, 409);
        }
        console.error("Clerk profile provisioning failed:", error.message);
        return json({
          code: "PROFILE_PROVISIONING_FAILED",
          error: "Could not provision your Truck Desk profile. Please try again.",
        }, 500);
      }

      if (userId !== clerkUserId) {
        console.error("Clerk profile provisioning returned an unexpected user ID.");
        return json({
          code: "PROFILE_ID_MISMATCH",
          error: "Truck Desk could not verify your profile. Please contact support.",
        }, 500);
      }

      return json({ userId: clerkUserId });
    } catch (cause) {
      if (cause instanceof IdentityError) return json({ error: cause.message }, cause.status);
      console.error("Unexpected Clerk identity sync error:", cause);
      return json({
        code: "IDENTITY_SYNC_FAILED",
        error: "Could not verify your Truck Desk identity. Please try again.",
      }, 500);
    }
  }),
};
