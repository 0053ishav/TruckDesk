import { withSupabase } from "npm:@supabase/server@1";
type BootstrapBody={displayName?:unknown;workspaceName?:unknown};
type ClerkUser={primary_email_address_id?:string|null;email_addresses?:Array<{id:string;email_address:string;verification?:{status?:string}}>} ;
function json(body:Record<string,unknown>,status=200){return Response.json(body,{status});}
export default {fetch:withSupabase({auth:"user"},async(request,context)=>{
 if(request.method!=="POST") return json({error:"Method not allowed."},405);
 const claims=context.userClaims as Record<string,unknown>|null;
 const clerkUserId=typeof claims?.sub==="string"?claims.sub:typeof claims?.id==="string"?claims.id:"";
 if(!clerkUserId) return json({error:"A signed-in owner session is required."},401);
 const allowedOwnerEmail=Deno.env.get("TRUCK_DESK_OWNER_EMAIL")?.trim().toLowerCase();
 const clerkSecret=Deno.env.get("CLERK_SECRET_KEY");
 if(!allowedOwnerEmail||!clerkSecret){console.error("Owner bootstrap requires TRUCK_DESK_OWNER_EMAIL and CLERK_SECRET_KEY secrets.");return json({error:"Owner setup is not configured yet. Ask the administrator to finish setup."},503);}
 try{
  const clerkResponse=await fetch("https://api.clerk.com/v1/users/"+encodeURIComponent(clerkUserId),{headers:{Authorization:"Bearer "+clerkSecret}});
  if(!clerkResponse.ok) return json({error:"Your Clerk session could not be verified. Sign in again."},401);
  const clerkUser=await clerkResponse.json() as ClerkUser;
  const primary=clerkUser.email_addresses?.find(item=>item.id===clerkUser.primary_email_address_id);
  if(!primary||primary.verification?.status!=="verified") return json({error:"Verify your email address before creating the owner workspace."},403);
  if(primary.email_address.trim().toLowerCase()!==allowedOwnerEmail) return json({error:"This email address is not authorized for the private owner pilot."},403);
  let parsedBody:unknown;
  try{parsedBody=await request.json();}catch{return json({error:"A valid JSON request body is required."},400);}
  if(!parsedBody||typeof parsedBody!=="object"||Array.isArray(parsedBody)) return json({error:"A valid JSON object is required."},400);
  const body=parsedBody as BootstrapBody;
  const displayName=typeof body.displayName==="string"?body.displayName.trim():"";
  const workspaceName=typeof body.workspaceName==="string"?body.workspaceName.trim():"";
  if(displayName.length<2||displayName.length>120||workspaceName.length<2||workspaceName.length>120) return json({error:"Name and workspace name must each contain 2 to 120 characters."},400);
  const {data:userId,error:linkError}=await context.supabaseAdmin.rpc("ensure_clerk_profile",{p_clerk_user_id:clerkUserId,p_email:primary.email_address,p_display_name:displayName});
  if(linkError||userId!==clerkUserId){console.error("Owner Clerk profile provisioning failed:",linkError?.message??"Returned user ID did not match Clerk subject.");return json({error:"Could not provision your Truck Desk profile."},500);}
  const {data:workspaceId,error:bootstrapError}=await context.supabaseAdmin.rpc("bootstrap_owner_workspace",{p_user_id:clerkUserId,p_display_name:displayName,p_workspace_name:workspaceName});
  if(bootstrapError){
   console.error("Owner workspace bootstrap failed:",bootstrapError.message);
   if(bootstrapError.message.includes("already initialized")) return json({error:"The private pilot workspace has already been initialized. Contact the administrator if you need access."},409);
   return json({error:"Owner workspace setup failed. Please contact support."},500);
  }
  return json({workspaceId});
 }catch(error){console.error("Unexpected owner bootstrap error:",error);return json({error:"Owner workspace setup failed. Please try again."},500);}
})};
