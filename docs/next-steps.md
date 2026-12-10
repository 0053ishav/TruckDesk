# What to do next — Founder checklist

## 1. Pull the branch

\`\`\`bash
git fetch origin
git switch feature/supabase-foundation
git pull origin feature/supabase-foundation
\`\`\`

If the branch is not local: \`git switch --track origin/feature/supabase-foundation\`.

## 2. Install

Use Node 22.13+ and pinned pnpm:

\`\`\`bash
node --version
corepack enable
corepack prepare pnpm@11.15.1 --activate
pnpm install
\`\`\`

## 3. Add local credentials

In Supabase Dashboard → Truck Desk project → Connect, copy Project URL and Publishable key (starts with \`sb_publishable_\`). Create \`apps/web/.env.local\` and \`apps/mobile/.env\`, using root \`.env.example\`. Do not paste credentials into chat or commit them.

## 4. Run the apps

\`\`\`bash
pnpm --filter web dev
pnpm --filter mobile start
\`\`\`

Mobile screens still use SQLite; Android records will not sync to cloud yet.

## 5. Run checks

\`\`\`bash
pnpm --filter @truck-desk/domain typecheck
pnpm --filter mobile lint
pnpm --filter web lint
pnpm --filter mobile exec tsc --noEmit
pnpm --filter web build
pnpm --filter mobile test:database
\`\`\`

Send me the first error exactly; do not randomly change dependencies.

## 6. Confirm login method

Recommendation: **email + password** for the first private pilot; it avoids SMS vendor setup and OTP delivery costs. Phone login can come later.

After you pull the branch, install and run checks, send me the results and confirm whether email/password is acceptable. Next we implement owner sign-in, secure workspace creation, then first-truck cloud persistence.

## Safety

Never share a service-role/secret key. Do not run \`supabase db reset\` against the cloud project. Do not use real personal data until onboarding, RLS tests, backups and recovery are complete. Keep SQLite intact until sync and conflict handling are proven.
