import { clerkMiddleware } from "@clerk/nextjs/server";

// Clerk must initialize on private/auth routes so server components can
// read the session. Individual server resources enforce authentication.
export default clerkMiddleware();

export const config = {
  // Keep the public homepage and legal pages independent of Clerk secrets.
  matcher: [
    "/dashboard(.*)",
    "/onboarding(.*)",
    "/vehicles(.*)",
    "/settings(.*)",
    "/login(.*)",
    "/sign-up(.*)",
  ],
};
