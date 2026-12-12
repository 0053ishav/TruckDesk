import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/onboarding(.*)",
  "/vehicles(.*)",
]);

export default clerkMiddleware(
  async (auth, request) => {
    if (isProtectedRoute(request)) {
      await auth.protect();
    }
  },
  { signInUrl: "/login" },
);

export const config = {
  // Public pages (/, /privacy-policy, /terms-of-service) stay outside Clerk.
  // Clerk session handling is enabled only on auth and private application routes.
  matcher: [
    "/dashboard(.*)",
    "/onboarding(.*)",
    "/vehicles(.*)",
    "/login(.*)",
    "/sign-up(.*)",
  ],
};
