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
type BootstrapBody = { displayName?: unknown; workspaceName?: unknown };
type ClerkUser = {
  primary_email_address_id?: string | null;
  email_addresses?: Array<{
    id: string;
    email_address: string;
    verification?: { status?: string };
  }>;
};
const IDENTITY_CONFLICT_CODE = "CLERK_EMAIL_IDENTITY_CONFLICT";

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
  if (!token) throw new IdentityError("A signed-in owner session is required.", 401);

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
      throw new IdentityError("A valid signed-in owner session is required.", 401);
    }
    return { userId: payload.sub, issuer };
  } catch (error) {
    if (error instanceof IdentityError) throw error;
    console.error("Clerk session JWT verification failed:", error instanceof Error ? error.message : "Unknown JWT verification error");
    throw new IdentityError("Your sign-in session could not be verified. Please sign in again.", 401);
  }
}

async function getVerifiedClerkUser(identity: ClerkIdentity) {
  const secretName = CLERK_ENVIRONMENTS[identity.issuer].secretEnv;
  const secret = Deno.env.get(secretName);
  if (!secret) {
    console.error("Missing Clerk environment secret:", secretName);
    throw new IdentityError("Owner setup is not configured yet.", 503);
  }

  const response = await fetch(
    "https://api.clerk.com/v1/users/" + encodeURIComponent(identity.userId),
    { headers: { Authorization: "Bearer " + secret } },
  );
  if (!response.ok) {
    console.error("Clerk Backend API rejected owner lookup:", response.status);
    throw new IdentityError("Your Clerk session could not be verified. Sign in again.", 401);
  }

  const user = await response.json() as ClerkUser;
  const primary = user.email_addresses?.find(item => item.id === user.primary_email_address_id);
  if (!primary || primary.verification?.status !== "verified") {
    throw new IdentityError("Verify your email address before creating the owner workspace.", 403);
  }
  return { email: primary.email_address };
}

export default {
  fetch: withSupabase({ auth: "none" }, async (request, context) => {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

    try {
      const clerkIdentity = await requireClerkUser(request);
      const clerkUser = await getVerifiedClerkUser(clerkIdentity);
      const allowedOwnerEmail = Deno.env.get("TRUCK_DESK_OWNER_EMAIL")?.trim().toLowerCase();

      if (!allowedOwnerEmail) {
        console.error("Missing required secret: TRUCK_DESK_OWNER_EMAIL");
        return json({ error: "Owner setup is not configured yet." }, 503);
      }
      if (clerkUser.email.trim().toLowerCase() !== allowedOwnerEmail) {
        return json({ error: "This email address is not authorized for the private owner pilot." }, 403);
      }

      let parsedBody: unknown;
      try {
        parsedBody = await request.json();
      } catch {
        return json({ error: "A valid JSON request body is required." }, 400);
      }
      if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
        return json({ error: "A valid JSON object is required." }, 400);
      }

      const body = parsedBody as BootstrapBody;
      const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
      const workspaceName = typeof body.workspaceName === "string" ? body.workspaceName.trim() : "";
      if (displayName.length < 2 || displayName.length > 120 || workspaceName.length < 2 || workspaceName.length > 120) {
        return json({ error: "Name and workspace name must each contain 2 to 120 characters." }, 400);
      }

      const { data: userId, error: linkError } = await context.supabaseAdmin.rpc("ensure_clerk_profile", {
        p_clerk_user_id: clerkIdentity.userId,
        p_email: clerkUser.email,
        p_display_name: displayName,
      });
      if (linkError) {
        if (linkError.message.includes(IDENTITY_CONFLICT_CODE)) {
          return json({
            code: IDENTITY_CONFLICT_CODE,
            error: "This verified email is already linked to another Truck Desk profile. Sign in with the original account or contact support for a safe account review. No existing profile or workspace data was changed.",
          }, 409);
        }
        console.error("Owner Clerk profile provisioning failed:", linkError.message);
        return json({
          code: "PROFILE_PROVISIONING_FAILED",
          error: "Could not provision your Truck Desk profile. Please try again.",
        }, 500);
      }
      if (userId !== clerkIdentity.userId) {
        return json({
          code: "PROFILE_ID_MISMATCH",
          error: "Truck Desk could not verify your profile. Please contact support.",
        }, 500);
      }

      const { data: workspaceId, error: bootstrapError } = await context.supabaseAdmin.rpc("bootstrap_owner_workspace", {
        p_user_id: clerkIdentity.userId,
        p_display_name: displayName,
        p_workspace_name: workspaceName,
      });
      if (bootstrapError) {
        console.error("Owner workspace bootstrap failed:", bootstrapError.message);
        if (bootstrapError.message.includes("already initialized")) {
          return json({
            error: "The private pilot workspace has already been initialized. Contact the administrator if you need access.",
          }, 409);
        }
        return json({ error: "Owner workspace setup failed. Please contact support." }, 500);
      }

      return json({ workspaceId });
    } catch (error) {
      if (error instanceof IdentityError) return json({ error: error.message }, error.status);
      console.error("Unexpected owner workspace bootstrap error:", error);
      return json({ error: "Owner workspace setup failed. Please try again." }, 500);
    }
  }),
};
