# Enterprise web implementation status

The enterprise web workspace uses the existing Next.js App Router, Clerk session, Supabase PostgreSQL and private Storage buckets. It remains a companion management portal; Android remains the quick-entry operational app.

## Implemented in this increment
- Persistent grouped sidebar, collapsible desktop navigation, mobile drawer, breadcrumb context, workspace name, reminder count, sign-out and global record search.
- Workspace-scoped pages for drivers, trips, collections, expenses, driver settlements, finance, reports, reminders, payment records, documents, service directory, language and account/security.
- Vehicle, driver and trip detail pages with tabbed related history.
- Server actions derive the workspace from the authenticated Clerk identity and owner membership. Client-supplied workspace IDs are not trusted.
- Trip freight, collections, expenses and driver settlement amounts use the trip's currency denomination. There is no FX conversion or cross-currency aggregation.
- Driver obligations are retained separately from payment entries; partial payments are not written over the original obligation.
- Financial records are voided rather than hard-deleted. User-entered reminders and compliance payment records remain clearly labelled.
- Private file uploads enforce type and 10 MB size limits; downloads use short-lived signed URLs after checking the record and workspace.
- Workspace CSV export includes operational records and financial amounts in minor units with explicit currency codes; private file contents are not embedded.
- Official service destinations from the initial documentation are seeded as draft-only entries. Official handoff is disabled until a human verifies and approves the record.

## Explicitly not claimed
- No live challan, tax, permit or government status.
- No payment processing, government login automation, OTP/CAPTCHA handling or unapproved APIs.
- No audited accounting, GST, customer-level receivables or net-profit reporting. Customer entities and due dates are not present in the current data model.
- Self-service account deletion requires an exact confirmation phrase, inventories and removes private files, deletes the single owner workspace and profile under owner-scoped RLS policies, then deletes the Clerk identity. Accounts owning multiple workspaces require operator-assisted handling. Storage cleanup and database deletion are sequential rather than a single cross-service transaction; a partial failure is surfaced and requires operator assistance.
- No deployment or physical device/browser acceptance test is implied by code commits.

## Acceptance checks still required
- Verify CI and production build on the final branch head.
- Test CRUD and cross-account denial with separate Clerk users.
- Test private upload/download/delete with an owner session and reject cross-workspace access.
- Exercise all currency minor-unit scales and ensure no mixed-currency totals.
- Test keyboard navigation, narrow desktop widths, mobile browser layout and real desktop browsers.
- Review Hindi strings with a fluent speaker and independently verify official service workflows before marking any service entry verified.
