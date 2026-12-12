import { clerkMiddleware } from "@clerk/nextjs/server";

export default clerkMiddleware();

export const config = {
  // Keep Clerk out of public pages so the homepage and legal pages can render
  // without requiring Clerk server credentials.
  matcher: [
    "/dashboard(.*)",
    "/onboarding(.*)",
    "/vehicles(.*)",
    "/login(.*)",
    "/sign-up(.*)",
  ],
};
