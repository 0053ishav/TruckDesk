## Summary

<!-- What does this PR change, why is it needed, and what user/business problem does it solve? -->

## Related issue

Closes #

## Change type

- [ ] Bug fix
- [ ] Feature
- [ ] Refactor
- [ ] Performance
- [ ] Documentation
- [ ] Chore / tooling
- [ ] Database / data model
- [ ] Security / privacy

## Scope

**Affected area(s):**
- [ ] Android app (`apps/mobile`)
- [ ] Web app (`apps/web`)
- [ ] Shared domain logic (`packages/domain`)
- [ ] Database / migrations (`supabase/` or local SQLite)
- [ ] CI / repository tooling
- [ ] Documentation

**Key implementation notes**

<!-- Briefly describe important design decisions, dependencies, data-flow changes, and any assumptions. -->

## Validation

Only check items that were actually run. Explain anything skipped in the notes below.

### Required checks

- [ ] Dependencies install cleanly with `pnpm install --frozen-lockfile`
- [ ] Relevant TypeScript checks pass
- [ ] Relevant automated tests pass
- [ ] No unrelated build, lint, or type-check regressions

### App-specific checks (when affected)

- [ ] Android bundle export passes: `pnpm --filter mobile exec expo export --platform android`
- [ ] Tested the changed flow on an Android device or emulator
- [ ] Web production build passes: `pnpm --filter web build`
- [ ] Web lint passes: `pnpm --filter web lint`
- [ ] Navigation, loading, empty, success, and error states checked where applicable
- [ ] UI checked for small screens, keyboard behavior, and accessible touch targets where applicable

### Shared domain and financial logic (when affected)

- [ ] Domain type-check passes: `pnpm --filter @truck-desk/domain typecheck`
- [ ] Domain tests pass: `pnpm --filter @truck-desk/domain test`
- [ ] Money values remain integer paise; no floating-point currency arithmetic introduced
- [ ] Freight agreed, collections received, operating expenses, and driver settlement remain separate
- [ ] Financial labels and calculations are accurate; no unsupported "profit" claims

### Database and persistence (when affected)

- [ ] Schema or migration changes are included and documented
- [ ] Existing local data remains readable after the change, or a safe migration path is provided
- [ ] Foreign keys, ownership boundaries, and relationships are enforced at the appropriate layer
- [ ] Inserts and multi-step updates use safe transactions where needed
- [ ] Empty database, existing database, and failure/retry paths considered
- [ ] Local-only storage and backup limitations are clearly communicated where applicable

## Data, security, and risk review

<!-- What could break? Consider data loss, financial inaccuracies, privacy, permissions, migrations, offline behavior, and release risk. -->

- [ ] No secrets, API keys, credentials, tokens, or private customer / truck-owner data added
- [ ] No sensitive driver identity documents or unnecessary personal data collected
- [ ] User input is validated; database queries use parameterized values
- [ ] No production or compliance claims are made without an authoritative source
- [ ] Backward compatibility and rollback / recovery implications have been considered
- [ ] Any new dependency is necessary and compatible with the existing Expo / React Native / Next.js workspace

## Screenshots / recording

<!-- Required for visible UI changes. Include before/after screenshots or a short recording where useful. Write "Not applicable" for non-UI changes. -->

## Release notes

<!-- One or two user-facing bullets, or "Not user-facing". -->

## Follow-up work

<!-- List known limitations, deferred work, rollout steps, or follow-up issues. Write "None" if there are no known follow-ups. -->
