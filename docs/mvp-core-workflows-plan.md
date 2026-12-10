# Android MVP Core Workflows

**Milestone branch:** `feature/mvp-core-workflows`  
**Base:** `main`  
**Status:** In progress — multiple saved drivers and per-trip driver selection added; trip-level financial summary is implemented; fresh CI and updated-build device recheck pending

## Objective

Deliver a usable Android MVP for a small truck owner to manage truck and driver details, trips, freight collections, trip expenses, driver settlements, and a clear operational financial overview.

## Scope and delivery checklist

- [x] **1. Connect the shared domain package to Expo**
  - Reuse shared business types, validation, and financial calculations from the mobile app.
  - Keep business rules out of screen components.
  - Mobile-facing validated financial entry point added at `apps/mobile/lib/trip-finance.ts`; CI typecheck, domain tests, mobile lint, and Expo Android export passed.

- [x] **2. Implement SQLite persistence**
  - Persist operational records locally for offline use.
  - Use versioned, forward-safe migrations.
  - Verify data survives app restarts and migrations.
  - Version 2 schema, append-only migrations, and automated integration tests passed in CI, including fresh setup, v1 upgrade, reopen persistence, future-version rejection, and invalid-value checks. CI and security workflows passed on commit `5a80ce5`.

- [x] **3. Truck and driver profiles**
  - View and edit the truck profile.
  - View and edit the assigned driver's basic profile.
  - Keep optional personal data to a minimum.
  - Delivered in merged PR #1; profile data is stored in SQLite and surfaced on the home screen. Truck profile supports multiple saved driver records with name, phone and notes. The trip form lets the owner select the driver for each trip; the selected driver ID is stored on that trip, so adding another driver never changes existing trip history. Automated multi-driver/per-trip selection regression test added.

- [x] **4. Trip management**
  - Create and view trips, including origin, destination, date, agreed freight, and notes.
  - Support in-progress and completed trip states.
  - Preserve trip history when a trip is completed.
  - Implemented trip creation/listing/completion operations and an Android screen; automated lifecycle and validation tests added. CI passed.

- [x] **5. Freight collections**
  - Record multiple advances and subsequent collections per trip.
  - Preserve each collection as a separate dated record.
  - Show total collected and remaining freight.
  - Implemented dated advance/subsequent collection records, per-trip history, and collected/remaining freight totals in the trip screen; automated validation and balance tests passed in CI on commit `56999aa`.

- [x] **6. Trip expenses**
  - Record dated expenses against a trip.
  - Initial categories: diesel, toll, driver expense/allowance, food, loading/unloading, repair/maintenance, and other.
  - Allow correction or deletion with safeguards.
  - Implemented the Expenses tab with trip selection, category-based expense entry, history, totals, editing, and confirmation-protected deletion. Added database integer-paise triggers and CRUD/validation tests passed in CI on commit `56999aa`.

- [x] **7. Driver settlements**
  - Record the agreed driver trip payment separately from trip allowances/expenses.
  - Track amount due and actual amount paid.
  - Support partial payments, preserve each payment as a dated record, and calculate outstanding driver payment.
  - Implemented per-trip agreed driver payment, payment history, partial payments, outstanding balance, and safeguards against overpayment or reducing the due below payments already made. Added append-only SQLite v4 triggers and migration/validation tests. TypeScript, lint, Expo export, domain/database tests, Android debug APK, and Security workflows passed on commit `c6b3c1d`.

- [x] **8. Dashboard**
  - Show truck, assigned driver, current trip, recent activity, trip count, freight recorded, expenses recorded, and outstanding freight.
  - Use precise labels; do not present trip contribution as net business profit.
  - Implemented a SQLite-backed dashboard summary for profile, trip count, agreed freight, trip expenses, per-trip-clamped outstanding freight, current active trip, and the eight most recently recorded trip/collection/expense/driver-payment events. All totals remain integer paise; empty/loading/error states and refresh-on-focus are handled. Added aggregation and empty-state tests; domain/database tests, Expo export, lint, typecheck, web build and Security passed on commit `04adac2`. A subsequent UI-only branch update is running fresh CI.

- [x] **9. Validation and tests**
  - Validate money as integer paise in the domain layer.
  - Test collection balances, expense totals, driver settlement, and trip contribution.
  - Test persistence, migration, and invalid-input paths.
  - Shared validation rejects invalid integer-paise inputs, unsupported collection/expense types and unsafe aggregate/contribution arithmetic. Added regression coverage for per-trip driver selection and for the combined trip financial summary; these new tests require fresh CI verification.

- [ ] **10. Android UI refinement**
  - Keep forms short and touch-friendly.
  - Use INR formatting and clear empty, loading, success, and error states.
  - Confirm destructive actions and verify on a physical Android device.
  - Owner reports an APK has already been installed and tested on a physical Android device. Device model, Android version, build variant and workflow artifact were not provided. The multi-driver selection and trip-economics changes in this follow-up require a fresh APK and focused recheck before Stage 10 can be accepted.
  - UI refinement committed: expense form now avoids the keyboard on screen resize, labels inputs for accessibility, and uses larger touch targets for trip selection, categories, save, edit and delete controls. Trip form inputs now expose accessibility labels and larger touch targets. Fresh CI is required for these UI changes.

## Financial invariants

1. Agreed freight and cash collected are separate values.
2. Remaining freight is `max(0, agreed freight - recorded collections)`.
3. Completing a trip does not settle freight or driver payments.
4. Operating expenses, driver trip payment obligation, and actual driver payments are distinct.
5. Trip contribution is an operational estimate, not net business profit.
6. Financial values use integer paise; never use floating-point currency arithmetic.

## Explicitly out of scope

- GPS/live tracking, route optimization, automatic fuel or toll imports.
- Driver login, payroll, customer portals, freight marketplace.
- Online payment processing, GST/accounting, AI/OCR.
- Vehicle compliance/document reminders and general maintenance management.
- Production multi-user backend/authentication in this local-first workflow milestone; production readiness requires a separate security and backend gate before real business records rely on the app.

## Delivery approach

Implement the checklist in small, reviewable commits on this single feature branch. Run relevant domain tests, mobile lint/typecheck, Expo Android export, and device checks as appropriate. Update this document as each item is completed. Do not merge until the MVP acceptance checks and required CI checks pass.


## Stage 10 device acceptance record

Do not mark Stage 10 complete until a real Android device has been used with the latest APK built from the current PR head.

### Device and build record

- Device model / Android version: owner reports physical-device testing; exact model/version not recorded
- APK workflow run / artifact: owner reports an APK is available and was tested; exact workflow run/artifact not recorded
- Installed app version / build variant: not recorded
- Tester / date: owner-reported test; exact date not recorded
- Follow-up: build and test a fresh APK containing the driver-history and trip-economics changes in this PR update

### Manual acceptance checklist

- [ ] App launches without crash; Home, Trips, Expenses and Truck tabs are visible and reachable above Android system navigation.
- [ ] Profile shows the saved truck and assigned driver; editing and reopening preserves the profile.
- [ ] Add a second driver in Truck profile; create separate trips with each driver selected in the Trips dropdown; verify each trip retains its selected driver in history.
- [ ] Create a trip with route, date, agreed freight and optional note; the trip appears under In progress.
- [ ] Record an advance and a subsequent freight collection; both records persist and remaining freight is clamped at zero if over-collected.
- [ ] Record expenses in at least Diesel and Driver allowance categories; totals and history are correct after leaving and reopening the screen.
- [ ] Set driver payment due, record a partial payment, and verify outstanding amount equals due minus paid; attempt an overpayment and confirm it is rejected.
- [ ] Complete the trip; it moves to Trip history without deleting collections, expenses or driver settlement records.
- [ ] Expanded trip details show operating expense total, agreed driver payment due and estimated trip contribution; verify contribution equals agreed freight minus operating expenses minus agreed driver payment.
- [ ] Dashboard totals, current trip and recent activity match the records entered above; dashboard wording does not claim audited net profit or live tracking.
- [ ] Test empty, loading, error and success states where reachable; verify the keyboard does not hide form fields or save actions.
- [ ] Confirm destructive expense deletion and verify the record disappears only after confirmation.
- [ ] Force-close and relaunch the app; verify all test records remain.
- [ ] Capture any layout defects, crashes or incorrect totals before acceptance.

### Acceptance outcome

- Result: owner reports an earlier APK passed physical-device testing; the updated PR build is not yet tested
- Defects / follow-up commits: multiple saved drivers, per-trip driver dropdown and trip financial summary implemented; fresh APK recheck pending
- Accepted by owner: pending for the updated build

Use test data only. Do not enter real customer or driver personal details during this acceptance run.

## MVP acceptance

The owner can independently create a trip, record freight collections and expenses, track driver settlement separately, complete a trip without losing financial history, and retrieve a correct trip financial summary and dashboard overview.
