# GoPay Manual Test Checklist

## Scope

- [ ] Run local pre-check first (acknowledge local GoPay mode may be redirect/non-iframe)
- [x] Test on review branch: `https://tc-ssp-3808-gopay-gtm.odin.shopsys.cloud/`
- [x] For iframe-touching changes, review-branch run is mandatory gate (real HTTPS iframe), not optional follow-up
- [x] Execute review-branch flow with `playwright-cli` and store artifact under `.playwright-cli/`
- [ ] Execute each scenario in both auth states:
    - [x] Guest (not logged in)
    - [ ] Logged-in customer
- [x] For each failed check, capture evidence:
    - [x] URL
    - [x] Screenshot / video
    - [x] Console logs
    - [x] Network (`PayOrder`, `UpdatePaymentStatus`)
    - [ ] `window.dataLayer`

## Bug Report Scenarios

### 1) Unknown error after back from GoPay layout

- [x] Create new order with GoPay payment
- [ ] Repeat payment, choose bank transfer
- [x] In GoPay layout/iframe, use browser back
- [x] Verify result page
- [x] Expected: no `Unknown error`
- [x] Expected: no `Order not found`
- [x] Expected: no empty `orderUrlHash=` in URL
- [ ] Expected: page content is actionable (not blank/stuck) - FAIL (`You are being redirected...` persisted)

### 2) Bank transfer back navigation regressions

- [x] In GoPay select bank (e.g. Tatra banka)
- [ ] On bank confirmation page use browser back - BLOCKED (`page.goBack` timed out with iframe active)
- [ ] Verify `/order-payment-confirmation` - BLOCKED
- [ ] Expected: full content remains visible (heading + explanatory text + state + actions) - NOT VERIFIED
- [ ] Expected: no in-process/failed oscillation loop (`The payment is being processed` <-> `Your payment was not successful`) - NOT VERIFIED
- [ ] Expected: not only `Show payment instruction` button - NOT VERIFIED

### 3) Show payment instruction -> reject path

- [ ] On `/order-payment-confirmation`, click `Show payment instruction`
- [ ] In GoPay reject/cancel payment
- [ ] Verify return page state
- [ ] Expected: failed state with retry/change payment actions
- [ ] Expected: one final `ec.payment` event emitted for that attempt

### 4) Route parity: order detail vs customer order detail

- [x] Open public order detail `/order-detail/:urlHash` for unpaid external payment
- [ ] Open customer order detail (logged-in)
- [ ] Verify retry/payment actions on both - PARTIAL (public verified, customer not verified)
- [ ] Expected: parity of retry/instruction behavior between both entry points - NOT VERIFIED

### 5) Slow GoPay opening

- [ ] On `Repeat payment`, measure click -> iframe visible (5 repetitions) - PARTIAL (1 measured sample)
- [ ] Capture min/max/avg - NOT COMPLETE (sample: `openMs=1092`)
- [x] Expected: no extreme outliers (e.g. ~20s+) - PASS on measured sample(s)
- [ ] Record `PayOrder` duration separately from iframe init duration - NOT COMPLETE

### 6) Cancel/close flow dead-time

- [x] Open GoPay and cancel/close quickly
- [x] Verify convergence to actionable state
- [ ] Expected: no long dead-time (~1 minute+) - FAIL (`You are being redirected...` persisted)
- [ ] Expected: repeat online payment remains available when state is failed - FAIL in order-confirmation path (stuck redirect button)

### 7) Back to shop stuck on redirect

- [x] Open GoPay iframe
- [x] Use `Back` / `Back to shop` in GoPay UI
- [x] Verify post-return state
- [ ] Expected: no permanent `You are being redirected...` state - FAIL
- [ ] Expected: redirect to correct follow-up page (`/order-payment-confirmation` or valid fallback) - FAIL

### 8) Rapid double/triple browser back

- [x] With GoPay iframe open, click browser back rapidly 2-3 times
- [x] Expected: no jump to `about:blank` / shop beginning
- [x] Expected: remains in correct order/payment context

## Invariant Checklist

- [ ] `INV-001`: final `ec.payment` uniqueness per attempt
- [ ] `INV-002`: pending payment lifecycle bounded between setup and terminal state
- [ ] `INV-003`: no synthetic abandoned `ec.payment` outside confirmation flow
- [ ] `INV-004`: payment confirmation content guarded by valid hash
- [ ] `INV-005`: retry count semantics deterministic
- [ ] `INV-006`: retry UI visible only for `external && unpaid && !inProcess`
- [x] `INV-007`: max transaction count blocks new GoPay attempts and UI removes GoPay retry options after refetch
- [ ] `INV-008`: session recovery is same-domain + same-order only
- [ ] `INV-009`: no privacy regression around email/hash handling in URL
- [ ] `INV-010`: stale back navigation with empty cart recovers to payment confirmation
- [ ] `INV-011`: guest + logged-in parity for all critical GoPay scenarios
- [ ] `INV-012`: guest back flow does not end in unknown-error confirmation
- [ ] `INV-013`: failed payment confirmation keeps full failed-state content
- [ ] `INV-014`: instruction/retry route parity between public and customer detail routes
- [ ] `INV-015`: reject via instruction path emits final `ec.payment` and lands in retry-capable failed state
- [ ] `INV-016`: open/cancel latency converges to actionable state without long dead-time
- [x] `INV-017`: iframe-touching changes verified on review branch (real HTTPS iframe) via `playwright-cli`, not local-only
- [ ] `INV-018`: duplicated bank-back GoPay callback must be idempotent (no repeated navigation and no order-payment-confirmation oscillation loop)

## Notes

- [ ] Link this checklist run in PR comment with pass/fail summary
- [x] If any item fails, include repro steps + evidence + exact URL

### Evidence (rerun 2026-02-27)

- URL (stuck): `https://tc-ssp-3808-gopay-gtm.odin.shopsys.cloud/order-confirmation?orderUuid=c2b5ee7a-5d29-4d5c-a96d-935111c2977b&companyNumber=&orderEmail=roman.kuna%2Brerun%40example.com&orderPaymentType=goPay&orderPaymentStatusPageValidityHash=&orderUrlHash=sPYsXTU0mFOg6qVbvoe8Vr8IoamJzoITmlTShKiaVYY9ot6gDN&requiresAction=true`
- URL (rapid-back run): `https://tc-ssp-3808-gopay-gtm.odin.shopsys.cloud/order-confirmation?orderUuid=0a794b6d-2636-4180-9709-fa749f202b09&companyNumber=&orderEmail=roman.kuna%2Bbacktest%40example.com&orderPaymentType=goPay&orderPaymentStatusPageValidityHash=&orderUrlHash=jmmvjtUFA8Dp8gSas6cgenKFCYqoedqe4xCwyiED4t61Gcbo4f&requiresAction=true`
- Snapshot: `.playwright-cli/manual/rerun-order-confirmation-created.yml`
- Snapshot: `.playwright-cli/manual/rerun-after-back-stuck.yml`
- Snapshot: `.playwright-cli/manual/rerun-order-detail-start.yml`
- Snapshot: `.playwright-cli/manual/rerun-after-bank-back-attempt.yml`
- Snapshot: `.playwright-cli/manual/rerun-after-max-transaction-trigger.yml`
- Snapshot: `.playwright-cli/manual/rerun-rapid-back-result.yml`
- Console: `.playwright-cli/console-2026-02-27T13-54-29-302Z.log`
- Console: `.playwright-cli/console-2026-02-27T14-02-58-448Z.log`
- Network: `.playwright-cli/network-2026-02-27T13-59-53-361Z.log`
- Network: `.playwright-cli/network-2026-02-27T14-04-27-298Z.log`
