import { withSupabase } from "npm:@supabase/server@1";

type BootstrapBody = {
  displayName?: unknown;
  workspaceName?: unknown;
};

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status });
}

export default {
  fetch: withSupabase({ auth: "user" }, async (request, context) => {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

    const userId = context.userClaims?.id;
    if (!userId) return json({ error: "A signed-in owner session is required." }, 401);

    const allowedOwnerEmail = Deno.env.get("TRUCK_DESK_OWNER_EMAIL")?.trim().toLowerCase();
    if (!allowedOwnerEmail) {
      console.error("Owner bootstrap is missing the TRUCK_DESK_OWNER_EMAIL secret.");
      return json({ error: "Owner setup is not configured yet. Ask the Truck Desk administrator to finish setup." }, 503);
    }

    try {
      const { data: { user }, error: userError } = await context.supabaseAdmin.auth.admin.getUserById(userId);
      if (userError || !user) return json({ error: "Your session is invalid. Sign in again." }, 401);
      if (!user.email_confirmed_at) return json({ error: "Verify your email address before creating the owner workspace." }, 403);
      if ((user.email ?? "").trim().toLowerCase() !== allowedOwnerEmail) {
        return json({ error: "This email address is not authorized for the private owner pilot." }, 403);
      }

      let parsedBody: unknown;
      try { parsedBody = await request.json(); } catch { return json({ error: "A valid JSON request body is required." }, 400); }
      if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
        return json({ error: "A valid JSON object is required." }, 400);
      }
      const body = parsedBody as BootstrapBody;
      const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
      const workspaceName = typeof body.workspaceName === "string" ? body.workspaceName.trim() : "";
      if (displayName.length < 2 || displayName.length > 120 || workspaceName.length < 2 || workspaceName.length > 120) {
        return json({ error: "Name and workspace name must each contain 2 to 120 characters." }, 400);
      }

      const { data: workspaceId, error: bootstrapError } = await context.supabaseAdmin.rpc("bootstrap_owner_workspace", {
        p_user_id: user.id,
        p_display_name: displayName,
        p_workspace_name: workspaceName,
      });
      if (bootstrapError) {
        console.error("Owner workspace bootstrap failed:", bootstrapError.message);
        if (bootstrapError.message.includes("already initialized")) {
          return json({ error: "The private pilot workspace has already been initialized. Contact the administrator if you need access." }, 409);
        }
        return json({ error: "Owner workspace setup failed. Please contact support." }, 500);
      }

      return json({ workspaceId });
    } catch (error) {
      console.error("Unexpected owner bootstrap error:", error);
      return json({ error: "Owner workspace setup failed. Please try again." }, 500);
    }
  }),
};
