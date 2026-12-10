import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return response({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return response({ error: "A signed-in owner session is required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const allowedOwnerEmail = Deno.env.get("TRUCK_DESK_OWNER_EMAIL")?.trim().toLowerCase();
  if (!supabaseUrl || !serviceRoleKey || !allowedOwnerEmail) {
    console.error("Owner bootstrap is missing required server configuration.");
    return response({ error: "Owner setup is not configured yet. Ask the Truck Desk administrator to finish setup." }, 503);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) return response({ error: "Your session is invalid. Sign in again." }, 401);
    if (!user.email_confirmed_at) return response({ error: "Verify your email address before creating the owner workspace." }, 403);
    if ((user.email ?? "").trim().toLowerCase() !== allowedOwnerEmail) {
      return response({ error: "This email address is not authorized for the private owner pilot." }, 403);
    }

    let body: { displayName?: unknown; workspaceName?: unknown };
    try { body = await request.json(); } catch { return response({ error: "A valid JSON request body is required." }, 400); }
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
    const workspaceName = typeof body.workspaceName === "string" ? body.workspaceName.trim() : "";
    if (displayName.length < 2 || displayName.length > 120 || workspaceName.length < 2 || workspaceName.length > 120) {
      return response({ error: "Name and workspace name must each contain 2 to 120 characters." }, 400);
    }

    const { data: workspaceId, error: bootstrapError } = await admin.rpc("bootstrap_owner_workspace", {
      p_user_id: user.id,
      p_display_name: displayName,
      p_workspace_name: workspaceName,
    });
    if (bootstrapError) {
      console.error("Owner workspace bootstrap failed:", bootstrapError.message);
      if (bootstrapError.message.includes("already initialized")) {
        return response({ error: "The private pilot workspace has already been initialized. Contact the administrator if you need access." }, 409);
      }
      return response({ error: "Owner workspace setup failed. Please contact support." }, 500);
    }

    return response({ workspaceId });
  } catch (error) {
    console.error("Unexpected owner bootstrap error:", error);
    return response({ error: "Owner workspace setup failed. Please try again." }, 500);
  }
});
