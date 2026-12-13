import { withSupabase } from "@supabase/server";
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "npm:jose@^5";

const CLERK_ENVIRONMENTS = {
  "https://select-vervet-1205.clerk.accounts.dev": {
    secretEnv: "CLERK_SECRET_KEY_DEVELOPMENT",
  },
  "https://clerk.ishav.space": {
    secretEnv: "CLERK_SECRET_KEY_PRODUCTION",
  },
} as const;

type ClerkIssuer = keyof typeof CLERK_ENVIRONMENTS;
type ClerkIdentity = { userId: string; issuer: ClerkIssuer };
const IDENTITY_CONFLICT_CODE = "CLERK_EMAIL_IDENTITY_CONFLICT";

type ClerkUser = {
  primary_email_address_id?: string | null;
  email_addresses?: Array<{
    id: string;
    email_address: string;
    verification?: { status?: string };
  }>;
  first_name?: string | null;
  last_name?: string | null;
};

class IdentityError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const jwksByIssuer = new Map<ClerkIssuer, ReturnType<typeof createRemoteJWKSet>>();

function getJwks(issuer: ClerkIssuer) {
  let jwks = jwksByIssuer.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json"));
    jwksByIssuer.set(issuer, jwks);
  }
  return jwks;
}

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status });
}

async function requireClerkUser(request: Request): Promise<ClerkIdentity> {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) throw new IdentityError("A signed-in Clerk session is required.", 401);

  try {
    // The unverified issuer is only used to select from this strict allowlist.
    // jwtVerify independently verifies the signature and issuer before use.
    const candidateIssuer = decodeJwt(token).iss;
    if (
      typeof candidateIssuer !== "string" ||
      !Object.prototype.hasOwnProperty.call(CLERK_ENVIRONMENTS, candidateIssuer)
    ) {
      throw new IdentityError("This sign-in environment is not authorized.", 401);
    }

    const issuer = candidateIssuer as ClerkIssuer;
    const { payload } = await jwtVerify(token, getJwks(issuer), {
      issuer,
      algorithms: ["RS256"],
    });
    if (
      payload.role !== "authenticated" ||
      typeof payload.sub !== "string" ||
      !payload.sub.startsWith("user_")
    ) {
      throw new IdentityError("A valid signed-in Clerk session is required.", 401);
    }
    return { userId: payload.sub, issuer };
  } catch (error) {
    if (error instanceof IdentityError) throw error;
    console.error("Clerk session JWT verification failed:", error instanceof Error ? error.message : "Unknown JWT verification error");
    throw new IdentityError("Your sign-in session could not be verified. Please sign in again.", 401);
  }
}

async function getVerifiedClerkIdentity(identity: ClerkIdentity) {
  const secretName = CLERK_ENVIRONMENTS[identity.issuer].secretEnv;
  const secret = Deno.env.get(secretName);
  if (!secret) {
    console.error("Missing Clerk environment secret:", secretName);
    throw new IdentityError("Clerk server configuration is missing.", 503);
  }

  const response = await fetch(
    "https://api.clerk.com/v1/users/" + encodeURIComponent(identity.userId),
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
      const clerkIdentity = await requireClerkUser(request);
      const identity = await getVerifiedClerkIdentity(clerkIdentity);
      const { data: userId, error } = await context.supabaseAdmin.rpc("ensure_clerk_profile", {
        p_clerk_user_id: clerkIdentity.userId,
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

      if (userId !== clerkIdentity.userId) {
        console.error("Clerk profile provisioning returned an unexpected user ID.");
        return json({
          code: "PROFILE_ID_MISMATCH",
          error: "Truck Desk could not verify your profile. Please contact support.",
        }, 500);
      }

      return json({ userId: clerkIdentity.userId });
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
