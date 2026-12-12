# Trip Financial Reconciliation

**Status:** Implemented in the Android trip-details workflow; validation pending on the current branch head.

## Purpose

Show one reconciled operational position for a trip using the existing financial ledgers. Do not create a second source of truth or store derived totals.

## Source records

- Agreed freight: the trip's original agreed freight amount.
- Collections received: sum of non-voided advance and subsequent collection records.
- Operating expenses: sum of trip expense records, including driver allowance/expense entries.
- Driver payment due: the agreed trip-level driver settlement amount.
- Actual driver payments: sum of the individual driver settlement payment entries.

All money values are integer paise. The calculation is derived at read time from these records.

## Calculations

```text
balance_to_collect = max(0, agreed_freight - collections_received)

driver_balance_due = max(0, driver_payment_due - actual_driver_payments)

estimated_trip_contribution =
  agreed_freight - operating_expenses - driver_payment_due

recorded_cash_position =
  collections_received - operating_expenses - actual_driver_payments
```

## Interpretation

- **Balance to collect** is based on recorded collections. It is not a customer account statement.
- **Driver balance due** is the unpaid portion of the agreed trip settlement.
- **Estimated trip contribution** uses agreed freight and the full driver obligation, regardless of how much has been collected or paid. It is not net business profit.
- **Recorded cash position** uses actual recorded inflows and outflows. It can be negative and must not be clamped to zero.
- Driver allowance/expense and agreed driver trip payment remain separate. Do not count the same payment in both.
- Completing a trip does not settle freight or driver payments.
- Over-collection does not create a negative balance to collect or offset another trip's balance.
- Corrections continue to follow the existing record correction/void rules; never overwrite the agreed freight with collections or derived totals.

## Validation

- Every amount is a safe integer number of paise.
- Collection and expense entries are positive.
- Driver payment entries are positive and their total cannot exceed the agreed driver payment due.
- Collection, expense, payment and cash-position arithmetic must remain within JavaScript's safe integer range.
- Use the shared domain calculation and validation; do not duplicate formulas in UI components.

## Acceptance checks

1. Multiple advances and subsequent collections sum correctly.
2. Freight outstanding is floored at zero for over-collection.
3. Multiple expenses sum correctly, including driver allowance as an operating expense.
4. Driver due, partial payments and remaining driver balance are shown separately.
5. Actual driver payments affect recorded cash position but do not reduce estimated trip contribution.
6. Negative recorded cash position remains visible.
7. Trip completion does not alter any financial amount or history.
8. Empty records display zero totals without errors.
9. Domain tests reject invalid amounts, driver overpayment and safe-integer overflow.

## Physical-device walkthrough

Use a disposable test trip; do not use a real customer's or driver's personal information.

1. Create a trip with agreed freight **₹1,20,000**.
2. Record two collections: advance **₹30,000**, then subsequent collection **₹40,000**.
3. Record three operating expenses: diesel **₹20,000**, toll **₹3,000**, and driver allowance **₹1,000**.
4. Set driver payment due to **₹15,000**.
5. Record two actual driver payments: **₹5,000** and **₹5,000**.
6. Close and reopen the trip, then compare every displayed total with the expected values below.

| Reconciliation line | Expected |
|---|---:|
| Agreed freight | ₹1,20,000 |
| Collections received | ₹70,000 |
| Balance to collect | ₹50,000 |
| Operating expenses | ₹24,000 |
| Driver payment due | ₹15,000 |
| Driver payments made | ₹10,000 |
| Driver balance due | ₹5,000 |
| Estimated trip contribution | ₹81,000 |
| Recorded cash position | ₹36,000 |

The driver allowance remains an operating expense; the separate ₹15,000 settlement is the agreed driver trip payment. Do not merge or double-count them. Actual driver payments reduce recorded cash position, not estimated trip contribution.

For the negative-cash check, use a separate test trip with collections **₹10,000**, expenses **₹20,000**, and actual driver payments **₹5,000**. Recorded cash position must display **−₹15,000**, not zero.

Also verify that completing the trip does not change any reconciliation figure, and that partial driver payments leave the correct driver balance due.
