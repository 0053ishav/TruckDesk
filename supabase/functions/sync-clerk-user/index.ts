import { withSupabase } from "npm:@supabase/server@1";
type ClerkUser = { id?: string; primary_email_address_id?: string | null; email_addresses?: Array<{id:string;email_address:string;verification?:{status?:string}}>; first_name?:string|null; last_name?:string|null };
class IdentityError extends Error { constructor(message:string, readonly status:number){super(message);} }
function json(body:Record<string,unknown>,status=200){return Response.json(body,{status});}
async function getVerifiedClerkIdentity(clerkUserId:string){
 const secret=Deno.env.get("CLERK_SECRET_KEY");
 if(!secret) throw new IdentityError("Clerk server configuration is missing.",503);
 const response=await fetch("https://api.clerk.com/v1/users/"+encodeURIComponent(clerkUserId),{headers:{Authorization:"Bearer "+secret}});
 if(!response.ok) throw new IdentityError("Could not verify the Clerk account.",401);
 const user=await response.json() as ClerkUser;
 const primary=user.email_addresses?.find(item=>item.id===user.primary_email_address_id);
 if(!primary||primary.verification?.status!=="verified") throw new IdentityError("Verify your primary email address before using Truck Desk.",403);
 return {email:primary.email_address,displayName:[user.first_name,user.last_name].filter(Boolean).join(" ").trim()||null};
}
export default {fetch:withSupabase({auth:"user"},async(request,context)=>{
 if(request.method!=="POST") return json({error:"Method not allowed."},405);
 const claims=context.userClaims as Record<string,unknown>|null;
 const clerkUserId=typeof claims?.sub==="string"?claims.sub:typeof claims?.id==="string"?claims.id:"";
 if(!clerkUserId) return json({error:"A signed-in Clerk session is required."},401);
 try{
  const identity=await getVerifiedClerkIdentity(clerkUserId);
  const {data:userId,error}=await context.supabaseAdmin.rpc("ensure_clerk_profile",{p_clerk_user_id:clerkUserId,p_email:identity.email,p_display_name:identity.displayName});
  if(error||userId!==clerkUserId){console.error("Clerk profile provisioning failed:",error?.message??"Returned user ID did not match Clerk subject.");return json({error:"Could not provision your Truck Desk profile."},500);}
  return json({userId:clerkUserId});
 }catch(cause){
  if(cause instanceof IdentityError) return json({error:cause.message},cause.status);
  console.error("Unexpected Clerk identity sync error:",cause);
  return json({error:"Could not verify your Truck Desk identity."},500);
 }
})};
