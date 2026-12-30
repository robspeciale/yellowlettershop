# Staff verification

## Check dashboard readings

Keep the pilot closed. Use the installed dependencies in the YLS root. These checks create fictional orders and intercept all database and provider traffic in memory. They need no credentials, live database, customer list, email, trial or printer.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --reporter dot --no-color --timeout 15000 tests/lib/admin/dashboard.test.ts tests/lib/admin/analytics-core.test.ts
```

For the related order and payment regressions, run the following command.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --reporter dot --no-color --timeout 15000 tests/lib/admin/dashboard.test.ts tests/lib/admin/analytics-core.test.ts tests/lib/admin/order-history.test.ts tests/lib/admin/order-detail-shape.test.ts tests/lib/admin/refund-review.test.ts tests/payments/order-payment.test.ts tests/payments/refund-core.test.ts tests/orders/mailing-review.test.ts tests/orders/dispatch-controls.test.ts tests/orders/checkout-owner.test.ts tests/orders/checkout-attempt.test.ts tests/orders/history-boundaries.test.ts tests/orders/customer-history.test.ts
```

1. Verify both platform roles. Deny signed-out users, ordinary users and a different viewer. Check private response headers and empty access rechecks. Exercise an account switch, a delayed response, sign-out, role loss and page restoration.
2. A successful service check verifies only the staff profile read. Stripe and AccuZIP must both display “Not checked” even with fictional keys present. The home page requests record counts and service status. It must never request balances, supplier access, receipt details or pricing history.
3. Count profile and order records separately. Include test records in those two operational counts. Include zero and 1,001 records. Withhold unavailable, incomplete and inconsistent results. Use UTC for creation and capture windows, with an exclusive boundary at the start of the next month.
4. The fictional ledger has three non-test captures and a separate test capture. Net amounts are $197.00 on December 31, $12.34 on January 1 and $0.00 after a full refund on January 2. Expect $209.34 across three captures and $69.78 per capture. The fourth, $999.99 test capture contributes nothing. The chart period affects only the daily view. Test 7, 30 and 90 days, empty results and fully refunded activity.
5. Check the original order, owner, quote, capture decision, intent, charge, USD amount, timestamps and confirmed refunds. A reserved capture without a matching order amount requires review. An unused authorization contributes no capture. Dates alone cannot prove money moved. Reject duplicate, missing, partial or unresolved records. Compare the daily and account views to the same order history.
6. Check incomplete responses explicitly. A 1,001-row result with only the first page present must never produce partial totals. The application checks the exact returned count before adding amounts. Include 41 payments to cross the 40-reference request boundary and repeat a receipt across requests.

The route checks use the installed Supabase client with a simulated transport. The screens use a simulated DOM. They cannot establish integrated database access, provider settlement, real browser navigation, layout or production readiness. Verify those separately. See [staff order checks](../../docs/order-incident-response.md#staff-order-checks) for reconciliation. Do not replay any payment or shipment to investigate a missing amount.
