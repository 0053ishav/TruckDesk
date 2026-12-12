import { clerkMiddleware } from "@clerk/nextjs/server";

// Run Clerk's request context for every application route. Server components
// that call auth() (including workspace loaders) require this proxy to run,
// even when the route was added after the original matcher was written.
// Public pages remain public: authentication is enforced by the page/API
// that needs it, not by this middleware.
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip Next.js internals and static assets, but include all application
    // routes so newly added workspace modules cannot bypass Clerk context.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API and tRPC routes, including paths with file-like names.
    "/(api|trpc)(.*)",
  ],
};
