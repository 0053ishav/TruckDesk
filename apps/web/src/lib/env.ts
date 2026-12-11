function required(name:string,value:string|undefined){if(!value)throw new Error("Missing environment variable: "+name);return value;}
export const env=Object.freeze({
 clerkPublishableKey:required("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
 supabaseUrl:required("NEXT_PUBLIC_SUPABASE_URL",process.env.NEXT_PUBLIC_SUPABASE_URL),
 supabasePublishableKey:required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
});
