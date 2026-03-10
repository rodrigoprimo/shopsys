# GoPay Gateway and ec.payment Flow

## Metadata

1. Status: Active source-of-truth
2. Last updated: 2026-02-27
3. Scope: Storefront + Frontend API + GoPay return flow + GTM `ec.payment`
4. Audience: Humans and coding agents
5. Rule: If code diverges from this spec, fix code first. Update spec only when functionality is intentionally extended.

## Precedence Policy

1. This file is the canonical behavior contract for GoPay return and `ec.payment`.
2. Executable tests listed in this file are authoritative enforcement.
3. Code implementation must follow 1 and 2.
4. Historical logs/plans are context only (non-normative unless promoted here).

## Spec Hierarchy

1. External oracle:
   - GoPay gateway return/callback behavior constraints (redirect/callback reality).
   - GTM semantic data layer specification (`ec.payment` semantics), currently tracked in local reference document:
     `/Users/janmo/Downloads/GTM specifikace sémantické datové vrstvy- vzor.md`.
2. Reference model:
   - This file (`gopay-gateway-and-ec-payment-flow.md`).
3. Conformance suite:
   - Storefront vitest, storefront Cypress, backend functional tests listed below.
4. Prose rationale:
   - Companion flow map (`docs/research/2026-02-18-gopay-flow-map.md`) is non-normative navigation aid only.
   - Research docs, plans, todos, session traces listed in Source Map.

## Human Summary

1. GoPay payment return must end on `/order-payment-confirmation`, not on `/order-confirmation` (that page is backup only).
2. Payment analytics emits `ec.payment` only from order/payment confirmation flow where payment status is resolved.
3. For one payment attempt, `final` event is sent max once.
4. Retry from order detail pages must stay on order detail page (public detail and customer account detail).
5. Checkout step transitions use `router.replace` (wizard-style history), stale empty-cart back-navigation with active GoPay session must recover to `/order-payment-confirmation`, and inline GoPay Back handling must neutralize repeated Back traversal.
6. Every critical GoPay flow in this spec must be validated in both auth states: guest (not logged in) and logged-in customer.
7. Any fix/refactor touching GoPay inline iframe behavior must be validated on review branch environment (HTTPS + real iframe), not only in local dev redirect mode.
8. Inline GoPay callback with same-origin `checkoutResult.url` (for example `Back to shop`) must explicitly close inline state and navigate out of redirect spinner state.

## End-to-End Flow (Order Creation + GoPay Payment)

### 1) Order creation and payment attempt bootstrap

1. Checkout creates order and enters external payment path.
2. Storefront starts GoPay attempt via `PayOrder`.
3. Backend resets `orderPaymentStatusPageValidityHash` before payment setup.
4. Backend returns GoPay setup + fresh hash in `PayOrder` response.
5. Storefront persists:
   - `gtmPendingPayment` for final analytics continuity,
   - `goPayPaymentSession` (without `orderEmail`) for redirect/hash recovery continuity.

References:

1. `packages/frontend-api/src/Model/Mutation/Payment/PaymentMutation.php:47`
2. `project-base/storefront/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.tsx:158`
3. `project-base/storefront/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.tsx:171`

### 2) Gateway redirection and return

1. GoPay `return_url` includes `orderIdentifier`, `orderPaymentStatusPageValidityHash`, `orderEmail`, `orderUrlHash`.
2. Primary landing page is `/order-payment-confirmation`.
3. `/order-confirmation` is defensive fallback:
   - if matching GoPay session exists, it must redirect to `/order-payment-confirmation`.
4. If `/order-payment-confirmation` arrives without validity hash, one-time session recovery rewrites URL.
5. `/order-payment-confirmation` sanitizes `orderEmail` query parameter from URL when present.
6. Empty `orderUrlHash` query values are sanitized out and must not be propagated to order-detail lookup.

References:

1. `packages/framework/src/Model/GoPay/GoPayOrderMapper.php:42`
2. `project-base/storefront/pages/order-confirmation.tsx:106`
3. `project-base/storefront/pages/order-payment-confirmation.tsx:54`

### 3) Payment status update and customer-visible states

1. `/order-payment-confirmation` runs `UpdatePaymentStatus` for current order and retries status refresh while payment is still `InProcess` (bounded retries).
2. Order payment content drives UX states:
   - `Successful`: payment success flow,
   - `InProcess`: waiting/verification flow,
   - `Failed`: retry flow (`PaymentsInOrderSelect`).
3. Retry on public/customer order detail uses inline completion behavior that keeps user on the same detail page.

References:

1. `project-base/storefront/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.ts:61`
2. `project-base/storefront/pages/order-payment-confirmation.tsx:157`
3. `project-base/storefront/components/Pages/Customer/OrderDetail/OrderDetailBasicInfo.tsx:113`

### 3.1) Browser history and stale-step recovery

1. Checkout step-to-step navigation (`cart -> transport/payment -> contact`) uses `router.replace` to avoid accumulating stale wizard URLs in browser history.
2. If a stale order step is reached with empty cart and valid `goPayPaymentSession`, storefront recovers to `/order-payment-confirmation` instead of staying on empty cart.
3. Cart page applies the same recovery guard for direct back-navigation landings on `/cart` with empty cart and valid session.
4. Recovery readers for stale-step/payment-confirmation flows consume `goPayPaymentSession` once, so one stale token cannot trigger repeated redirects.
5. GoPay inline callback with same-origin return URL must resolve to explicit storefront navigation (no indefinite `You are being redirected...` state).

References:

1. `project-base/storefront/components/Pages/Cart/cartUtils.ts:17`
2. `project-base/storefront/components/Pages/Order/TransportAndPayment/transportAndPaymentUtils.tsx:335`
3. `project-base/storefront/components/Pages/Order/ContactInformation/contactInformationUtils.ts:50`
4. `project-base/storefront/utils/cart/useOrderPagesAccess.ts:22`
5. `project-base/storefront/pages/cart.tsx:31`

### 4) Analytics (`ec.payment`) and idempotence

1. `final` event is owned by payment confirmation flow; `/order-confirmation` emits only guarded fallback.
2. Dedupe is by payment attempt key for `final` event.
3. Storefront must not emit synthetic non-gateway failure classification via extra `ec.payment` events.

References:

1. `project-base/storefront/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.ts:68`
2. `project-base/storefront/pages/order-confirmation.tsx:130`
3. `project-base/storefront/gtm/utils/gtmPaymentEventDedup.ts:16`

## Agent Contract

1. Do not redesign this flow from scratch without explicit approval.
2. Keep `final` ownership in payment confirmation flow.
3. Keep dedupe by payment attempt key.
4. Keep session-recovery guards (same domain + same `orderUuid`).
5. If a bug is found, patch code, tests, and this spec source map.
6. For every new GoPay test scenario, add both guest and logged-in variant; missing one variant means scenario is incomplete.

## Functional Contract

### 1) Payment attempt creation

1. GoPay attempt starts via `PayOrder` mutation.
2. Backend resets `orderPaymentStatusPageValidityHash` before creating payment setup.
3. Backend returns new hash in `PayOrder` response for frontend recovery.

References:

1. `packages/frontend-api/src/Model/Mutation/Payment/PaymentMutation.php:47`
2. `packages/frontend-api/src/Model/Mutation/Payment/PaymentMutation.php:50`
3. `packages/framework/src/Model/Payment/PaymentSetupCreationData.php:11`
4. `packages/frontend-api/src/Resources/config/graphql-types/ModelType/Payment/PaymentSetupCreationDataDecorator.types.yaml:9`
5. `project-base/storefront/graphql/requests/orders/mutations/PayOrderMutation.graphql:8`

### 2) GoPay return URL contract

1. `return_url` must include:
   - `orderIdentifier`,
   - `orderPaymentStatusPageValidityHash`,
   - `orderEmail`,
   - `orderUrlHash`.

Reference:

1. `packages/framework/src/Model/GoPay/GoPayOrderMapper.php:42`

### 3) Page ownership

1. `/order-payment-confirmation` is the primary return page.
2. `/order-confirmation` is backup and can self-heal to payment confirmation.
3. If GoPay session is present and matches `orderUuid`, `/order-confirmation` must redirect to `/order-payment-confirmation`.
4. If payment confirmation URL misses hash, page tries one-time session recovery and rewrites URL.

References:

1. `project-base/storefront/pages/order-confirmation.tsx:106`
2. `project-base/storefront/pages/order-confirmation.tsx:117`
3. `project-base/storefront/pages/order-payment-confirmation.tsx:54`
4. `project-base/storefront/pages/order-payment-confirmation.tsx:72`

### 4) Order detail retry behavior

1. Public order detail and customer order detail must allow retry when order is:
   - external payment,
   - unpaid,
   - not in process.
2. Retry from these pages uses `goPayCheckoutCompletionBehavior="stayOnCurrentPage"`.
3. User remains on detail page after inline completion path.

References:

1. `project-base/storefront/components/Pages/Customer/OrderDetail/OrderDetailBasicInfo.tsx:52`
2. `project-base/storefront/components/Pages/Customer/OrderDetail/OrderDetailBasicInfo.tsx:113`
3. `project-base/storefront/components/Pages/Customer/OrderDetail/OrderDetailBasicInfo.tsx:115`
4. `project-base/storefront/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.tsx:89`

### 5) Checkout history behavior

1. Order creation transition to `/order-confirmation` remains `router.replace` (not `push`).
2. Browser back during inline iframe flow is guarded by `window.history.go(1)` before completion handling, and must not execute duplicate completion logic on rapid repeated `popstate`.
3. GoPay callback dedupe must apply only to terminal callback handling (internal return / empty callback), so non-terminal external callback (`bank`, `3DS`, etc.) cannot block later terminal completion callback.

References:

1. `project-base/storefront/components/Pages/Order/ContactInformation/contactInformationUtils.ts:172`
2. `project-base/storefront/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.tsx:309`
3. `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.test.tsx:242`
4. `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.test.tsx:301`

## GTM ec.payment Contract

### 1) Event shape

1. Event name: `ec.payment`
2. Required payload:
   - `id`,
   - `isPaymentSuccessful`,
   - `paymentRetryCount`,
   - `paymentType`
3. Optional payload:
   - `PaymentFalseReason` only when payment gateway provides textual failure reason.
   - If gateway reason is unavailable, `PaymentFalseReason` must be omitted or `undefined`.

References:

1. `/Users/janmo/Downloads/GTM specifikace sémantické datové vrstvy- vzor.md:371`
2. `/Users/janmo/Downloads/GTM specifikace sémantické datové vrstvy- vzor.md:378`
3. `project-base/storefront/gtm/enums/GtmEventType.ts:15`
4. `project-base/storefront/gtm/factories/getGtmPaymentEvent.ts:11`
5. `project-base/storefront/gtm/types/events.ts:196`

### 2) final event

1. Primary source is payment confirmation update flow.
2. Fallback source is `/order-confirmation`, but only when redirect to payment confirmation is not expected.
3. `final` is emitted only for terminal payment state (`isPaid` or not in process).
4. Same attempt cannot send two `final` events.

References:

1. `project-base/storefront/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.ts:68`
2. `project-base/storefront/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.ts:79`
3. `project-base/storefront/pages/order-confirmation.tsx:135`
4. `project-base/storefront/pages/order-confirmation.tsx:161`

### 3) Idempotence and attempt identity

1. Dedupe uses `sessionStorage`.
2. Attempt key format uses:
   - `orderUuid`,
   - `paymentRetryCount`,
   - optional `paymentName`.
3. Same attempt can produce at most one `final` event.

References:

1. `project-base/storefront/gtm/utils/gtmPaymentEventDedup.ts:5`
2. `project-base/storefront/gtm/utils/gtmPaymentEventDedup.ts:16`
3. `project-base/storefront/gtm/utils/gtmPaymentEventDedup.ts:22`
4. `project-base/storefront/gtm/utils/gtmPaymentEventDedup.ts:34`

## Storage Lifecycle

### 1) gtmPendingPayment

1. Created after successful `PayOrder` setup in GoPay gateway component.
2. Cleared on:
   - terminal final handling (`isPaid` or not in process),
   - gateway init/script errors.

References:

1. `project-base/storefront/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.tsx:158`
2. `project-base/storefront/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.ts:91`
3. `project-base/storefront/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.tsx:232`
4. `project-base/storefront/gtm/utils/gtmPaymentEventLocalStorage.ts:3`

### 2) goPayPaymentSession

1. Stores recovery data (`orderUuid`, `orderUrlHash`, hash, domain, timestamp).
2. Read only if domain matches current runtime domain.
3. Recovery paths that should be single-shot must use consume semantics (`read + remove`) instead of plain read.
4. Used by:
   - `/order-confirmation` self-heal redirect,
   - `/order-payment-confirmation` missing hash recovery,
   - GoPay inline completion redirect logic,
   - stale-step empty-cart recovery in order/cart routes.
5. Cleared after terminal payment status handling.
6. Domain match for session read is normalized for trailing slash differences.

References:

1. `project-base/storefront/utils/goPayPaymentSessionStorage.ts:5`
2. `project-base/storefront/utils/goPayPaymentSessionStorage.ts:30`
3. `project-base/storefront/utils/goPayPaymentSessionStorage.ts:63`
4. `project-base/storefront/pages/order-confirmation.tsx:107`
5. `project-base/storefront/pages/order-payment-confirmation.tsx:86`
6. `project-base/storefront/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.tsx:147`
7. `project-base/storefront/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.ts:92`
8. `project-base/storefront/utils/cart/useOrderPagesAccess.ts:24`
9. `project-base/storefront/pages/cart.tsx:36`
10. `project-base/storefront/utils/goPayPaymentSessionStorage.ts:14`

## Retry Count Semantics

1. Standard GoPay final path:
   - `paymentRetryCount = max(0, paymentTransactionsCount - 1)`
2. Payment-change path (non-gateway special case) keeps legacy-compatible logic.

References:

1. `project-base/storefront/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.ts:73`
2. `project-base/storefront/components/PaymentsInOrderSelect/paymentInOrderSelectUtils.ts:65`

## Known Dead Ends and Why They Were Rejected

1. Attempt to rely only on `router.replace` history masking in checkout hook:
   - did not reliably prevent brief mount of `/order-confirmation`,
   - still allowed duplicate GTM in some transitions.
2. Attempt to solve with long unmasked URL in browser history:
   - technically worked for some cases,
   - rejected due to UX and brittleness.
3. Attempt to add extra Makefile runtime parameter for Cypress debug level:
   - rejected as unnecessary,
   - Cypress should consume env from standard env files.
4. Attempt to rely only on one emitter location without defensive dedupe:
   - too risky due to race windows and fallback routes.

## Invariants

1. `INV-001`: final uniqueness per attempt.
2. `INV-002`: pending payment exists only between setup and terminal handling.
3. `INV-003`: no synthetic abandoned `ec.payment` event is emitted outside confirmation flow.
4. `INV-004`: payment confirmation content unlocked only by matching hash.
5. `INV-005`: retry count semantics are stable and deterministic.
6. `INV-006`: retry UI visible only for unpaid external payment without in-process state.
7. `INV-007`: max transaction count blocks new GoPay attempts, surfaces explicit user-facing error feedback, and removes GoPay retry options from selectable payment methods after refresh/refetch.
8. `INV-008`: session recovery uses same order and domain only.
9. `INV-009`: `orderEmail` in return URL is handled as temporary compatibility behavior and tracked as explicit privacy gap until removed.
10. `INV-010`: if valid GoPay session exists, stale checkout/cart back-navigation with empty cart recovers to payment confirmation instead of trapping user on empty cart.
11. `INV-011`: every GoPay flow invariant in this document must have guest and logged-in conformance coverage.
12. `INV-012`: guest user must not land on unknown-error confirmation state after browser-back from GoPay layout in repeat-payment flow.
13. `INV-013`: when payment state is `Failed`, `/order-payment-confirmation` must keep failed-state content (heading + explanatory text + retry/change options), not collapse to instruction-only UI.
14. `INV-014`: payment-instruction continuation path (`Show payment instruction`) must have route parity for both detail entry points (public order detail and customer order detail) and both auth states.
15. `INV-015`: rejecting payment via payment-instruction continuation path must emit one final `ec.payment` event for that attempt and transition to retry-capable failed state.
16. `INV-016`: GoPay open/cancel latency must converge to an actionable state (gateway shown or explicit recoverable error/retry UI) without long dead time.
17. `INV-017`: every change touching GoPay inline iframe flow must pass review-branch verification with real HTTPS iframe behavior (not only local redirect-mode behavior) before sign-off; verification must include `playwright-cli` run on the review branch.
18. `INV-018`: GoPay callback handling must be idempotent; repeated same-origin callback delivery (for example duplicated `checkoutResult.url` from bank back path) must not trigger repeated navigation or oscillating order-payment-confirmation content states. Polling gaps (temporary empty mutation payload) must preserve the last known status and must not fallback UI from `inProcess` to `failed`.

## Invariant Enforcement Matrix

| Invariant | Runtime / code guard | Conformance guard | Status |
|---|---|---|---|
| `INV-001` final uniqueness per attempt | `gtmPaymentEventDedup` (`final` kind dedupe by attempt key) | `project-base/storefront/vitest/gtm/gtmPaymentEventDedup.test.ts`, `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.test.ts`, `project-base/storefront/vitest/pages/order-confirmation.test.tsx` | Enforced |
| `INV-002` pending payment lifecycle is bounded | create/remove flow in GoPay gateway + final handlers | `project-base/storefront/vitest/gtm/gtmPaymentEventLocalStorage.test.ts`, `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.test.tsx` | Enforced |
| `INV-003` no synthetic abandoned `ec.payment` event | no runtime abandoned emitter; `ec.payment` is emitted only by confirmation/fallback final flow | `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.test.ts`, `project-base/storefront/vitest/pages/order-confirmation.test.tsx` | Enforced |
| `INV-004` payment status page requires matching hash | mutation check in backend + hash recovery path in frontend | `project-base/app/tests/FrontendApiBundle/Functional/Order/GetOrderSentPageContentTest.php`, `project-base/storefront/vitest/pages/order-payment-confirmation.test.tsx` | Enforced |
| `INV-005` retry count semantics deterministic | explicit retry count formulas in payment status/update handlers | `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.test.ts`, `project-base/storefront/vitest/components/PaymentsInOrderSelect/paymentInOrderSelectUtils.test.ts` | Enforced |
| `INV-006` retry UI visibility constraints | order detail guard conditions in `OrderDetailBasicInfo` | No dedicated UI-level regression test currently linked | Gap |
| `INV-007` max transaction count blocks new attempts and updates retry UI | gateway error handling for `max-transaction-count-reached` + payment-list refetch and GoPay-option filtering (including auto-triggered GoPay branch after payment-method switch) | `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.test.tsx`, `project-base/storefront/vitest/components/PaymentsInOrderSelect/PaymentsInOrderSelect.test.tsx` | Enforced |
| `INV-008` session recovery is same-domain and same-order only | domain + order checks in session storage/readers and page guards | `project-base/storefront/vitest/utils/goPayPaymentSessionStorage.test.ts`, `project-base/storefront/vitest/pages/order-confirmation.test.tsx`, `project-base/storefront/vitest/pages/order-payment-confirmation.test.tsx` | Enforced |
| `INV-009` return URL privacy minimization for `orderEmail` | current compatibility requires `orderEmail` in query; hardening design pending | No dedicated conformance test; security hardening rollout tests pending | Gap |
| `INV-010` stale empty-cart back-navigation recovery | order/cart guards use `goPayPaymentSession` redirect to `/order-payment-confirmation` | No dedicated conformance test currently linked | Gap |
| `INV-011` guest/logged parity for all GoPay scenarios | process guard only (spec policy), no universal runtime guard | No auth-matrix conformance suite linked for all scenarios | Gap |
| `INV-012` no unknown-error page for guest back-from-gateway | expected route params/session recovery should keep guest lookup valid (`orderUrlHash`/identifier path) | `project-base/storefront/vitest/pages/order-payment-confirmation.test.tsx` (empty `orderUrlHash` sanitation + hash resolution); missing full guest browser-back E2E | Partial |
| `INV-013` failed-state content completeness on payment confirmation | failed content branch should not be replaced by instruction-only branch | No dedicated regression for bank-transfer back navigation rendering regression | Gap |
| `INV-014` payment-instruction route parity across detail routes | expected parity between public and customer detail actions | No parity regression test between `/order-detail/:urlHash` and `/customer/order-detail` | Gap |
| `INV-015` final event on reject via instruction continuation | final-event emission path should run after reject transition from instruction flow | `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.test.ts` (in-process retry -> terminal final emit); missing full instruction-path E2E | Partial |
| `INV-016` no long dead-time after open/cancel | gateway init retries/error handling exist but no SLA assertion | No timing-bound E2E regression for open/cancel latency convergence | Gap |
| `INV-017` review-branch iframe verification is mandatory for iframe-touching changes | process gate only (environment-level), local dev may run redirect path instead of iframe; review branch must be validated via `playwright-cli` on real HTTPS iframe | No automated pipeline gate that blocks merge without review-branch iframe run evidence | Gap |
| `INV-018` callback idempotence for bank back path | one-shot callback guards in `GoPayGateway` and `ShowPaymentInstructionButton` prevent repeated handling; same-URL internal return is short-circuited; external callback cannot block later terminal callback; polling keeps last known payment status when mutation response is temporarily empty | `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.test.tsx` (duplicated callback + external->terminal callback sequences), `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.test.ts` (last-known-status regression), review-branch manual scenario 2/7 checklist | Partial |

## Gap Remediation Plan

### 1) `INV-006` retry UI regression gap

1. Add storefront component test for `OrderDetailBasicInfo`:
   - retry visible only when `hasExternalPayment && !isPaid && !hasPaymentInProcess`,
   - retry hidden otherwise.
2. Assert `PaymentsInOrderSelect` receives `goPayCheckoutCompletionBehavior="stayOnCurrentPage"`.
3. Add E2E assertion from both public and customer detail routes that inline completion keeps current detail route.
4. Link new tests in Invariant Enforcement Matrix and Test Checklist.

### 2) `final` terminal-state enforcement

1. `final` event emission is terminal-only:
   - allowed: `Successful`, `Failed`,
   - blocked: `InProcess`.
2. Keep pending/session storage until terminal state is reached.
3. Maintain unit coverage that verifies no final emit and no cleanup in `InProcess`.

### 3) `goPayPaymentSession` TTL

1. TTL is enforced as 30 minutes in `getGoPayPaymentSession`.
2. Keep vitest coverage for fresh vs stale session acceptance.
3. Any change to TTL must update this spec and related tests in the same iteration.

### 4) `orderEmail` URL privacy gap (`INV-009`)

1. Design replacement for email-in-query:
   - preferred: opaque short-lived return token resolved server-side.
2. Extend backend return contract to include token and server resolver endpoint/logic.
3. Update storefront pages and session recovery to consume token path first.
4. Keep compatibility mode for existing links for one release window.
5. Add:
   - backend functional tests for token validity and expiry,
   - storefront tests for token-first flow and compatibility fallback,
   - E2E flow with no email in URL.
6. After rollout, remove `orderEmail` from `return_url` and close `INV-009` gap.

### 5) `INV-010` stale-step recovery coverage gap

1. Add storefront unit tests for `useOrderPagesAccess`:
   - empty cart + valid session => redirect to `/order-payment-confirmation`,
   - empty cart + no session => redirect to `/cart`,
   - contact page without selected transport/payment => redirect to transport/payment step.
2. Add page-level test for `/cart`:
   - empty cart + valid session => redirect to `/order-payment-confirmation`.
3. Add E2E back-navigation scenario:
   - complete order with GoPay,
   - back to stale order/cart route,
   - assert recovery to payment confirmation route.

### 6) Auth parity and incident regressions (`INV-011` to `INV-018`)

1. Add auth-matrix wrapper to every GoPay scenario:
   - guest variant,
   - logged-in variant.
2. Add regression scenario for guest repeat-payment flow:
   - start from unpaid order,
   - switch to GoPay bank transfer,
   - use browser back from GoPay layout,
   - assert no unknown-error fallback and valid order data rendering.
3. Add regression scenario for payment-confirmation failed rendering:
   - bank transfer selection flow,
   - browser back from bank-selection page,
   - assert failed heading/text + retry/change payment block remains visible.
4. Add regression scenario for instruction-continuation reject:
   - open `Show payment instruction`,
   - reject payment in GoPay,
   - assert failed retry state and one final `ec.payment` event emission.
5. Add parity scenario for route availability:
   - assert instruction continuation/retry path from both `/order-detail/:urlHash` and `/customer/order-detail`.
6. Add latency-bound E2E assertions:
   - gateway open convergence (bounded),
   - cancel/close convergence to actionable UI (bounded).
7. Add callback-idempotence regression scenario:
   - trigger bank-back path that returns from GoPay with same-origin URL more than once,
   - assert single convergence path (no in-process/failed oscillation loop and no blank intermediate terminal state).

### 7) Environment parity gate for iframe changes (`INV-017`)

1. For any change touching GoPay iframe flow (`GoPayGateway`, popstate/back handling, inline completion, instruction continuation):
   - run local verification first (fast feedback; local may use redirect-mode instead of real iframe),
   - push branch and wait for review branch deploy,
   - run the same critical scenario on review branch with real HTTPS iframe behavior using `playwright-cli`.
2. Required evidence in PR notes:
   - tested URL of review branch,
   - explicit note that local run was redirect-mode (or equivalent non-iframe) and review run was real iframe over HTTPS,
   - `playwright-cli` scenario/artifact reference,
   - scenario steps,
   - observed result for both guest and logged-in variant.
3. Do not close bugfix as done until review-branch iframe check is explicitly marked passed.

## Drift Gates and Completion Criteria

1. If behavior contract changes, update this spec, conformance tests, and rationale in the same iteration.
2. Do not close a fix before:
   - targeted tests for touched invariants pass,
   - relevant static/type checks pass,
   - relevant conformance suite (vitest/cypress/backend functional) passes,
   - for iframe-touching changes: review-branch real-iframe verification is passed and documented.
3. If an invariant lacks guard coverage, mark it as `Gap` in this matrix until covered.
4. Historical logs may justify decisions, but cannot override this canonical spec.

## 30-Day Question Bank (Agent Retention)

1. Which flow emits `ec.payment` and what prevents duplicate `final` events for one attempt?
2. Which page is primary owner of GoPay `final` and why is `/order-confirmation` only fallback?
3. What exact values define payment attempt identity for dedupe?
4. What happens when return URL misses `orderPaymentStatusPageValidityHash`?
5. Which guards prevent cross-domain session recovery misuse?
6. Which invariant currently has explicit gap status and what test should close it?
7. Which scenarios are mandatory in both guest and logged-in variants before a GoPay change can be merged?

## Test Checklist

### 1) Storefront unit/integration

1. `gtmPaymentEventDedup` behavior.
2. `order-confirmation` redirect + fallback emit rules.
3. `paymentConfirmationUtils` final emit once and cleanup.
4. `GoPayGateway` pending/session save and error cleanup.
5. `order-payment-confirmation` hash recovery.
6. order detail retry logic.
7. final emit semantics: emit on `Successful`/`Failed`, do not emit on `InProcess`.
8. `goPayPaymentSession` TTL behavior.
9. stale-step empty-cart recovery to payment confirmation.
10. guest/logged auth parity for all GoPay scenarios listed in this checklist.
11. guest repeat-payment back-from-gateway must not end in unknown-error confirmation.
12. failed payment confirmation must keep full failed-state content after bank-transfer back navigation.
13. reject-from-instruction must emit one final `ec.payment` event and return actionable retry state.
14. payment-instruction/retry route parity between public and customer detail routes.
15. latency-bound convergence after gateway open/cancel.
16. for iframe-touching changes: repeat critical scenario on review branch with real iframe and record result.
17. max-transaction-count path must show explicit error feedback and hide GoPay options after refetch.
18. duplicated GoPay return callback must converge once (no repeated same-URL routing / no status oscillation loop).

Key tests:

1. `project-base/storefront/vitest/gtm/gtmPaymentEventDedup.test.ts`
2. `project-base/storefront/vitest/pages/order-confirmation.test.tsx`
3. `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.test.ts`
4. `project-base/storefront/vitest/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.test.tsx`
5. `project-base/storefront/vitest/pages/order-payment-confirmation.test.tsx`

### 2) Backend functional

1. Mismatched hash must not unlock payment page content.
2. Matching hash unlock path remains valid.

Key tests:

1. `project-base/app/tests/FrontendApiBundle/Functional/Order/GetOrderSentPageContentTest.php:190`
2. `project-base/app/tests/FrontendApiBundle/Functional/Payment/PaymentMutationTest.php:27`

### 3) E2E guards

1. Session redirect from order confirmation to payment confirmation.
2. Missing hash recovery.
3. Guest and logged-in variants for all GoPay return/retry scenarios.
4. Browser-back regressions from GoPay layout and bank selection page.
5. Final `ec.payment` emission on reject-from-instruction path.
6. Route parity checks between public and customer detail retry/instruction actions.
7. Review-branch re-run of iframe scenarios after deployment (HTTPS real iframe behavior).
8. Duplicate-callback bank-back scenario must not produce status oscillation on `/order-payment-confirmation`.

Key test:

1. `project-base/storefront/cypress/e2e/order/gopayReturnFlow.cy.ts:37`

### 4) E2E stability for screenshots

1. `ERROR_DEBUGGING_LEVEL` must be `no-debug` or `console` unless explicitly overridden for local debugging.
2. Keep standard make-based acceptance flow.

References:

1. `project-base/storefront/cypress/support/index.ts:40`
2. `project-base/storefront/cypress/support/index.ts:65`
3. `Makefile:170`

## Source Map

### 1) Architecture and supporting docs

1. `docs/research/2026-02-18-gopay-flow-map.md`
2. `docs/research/2026-01-23-gtm-payment-tracking-flow-analysis.md`
3. `docs/research/2026-02-20-payment-return-privacy-market-analysis.md`
4. `docs/research/2026-02-20-local-https-gopay-iframe-test-plan.md`
5. `/Users/janmo/Downloads/GTM specifikace sémantické datové vrstvy- vzor.md`

### 2) Temporary plans and todos

1. `.claude/plans/lovely-exploring-cerf.md`
2. `.claude/plans/sparkling-waddling-chipmunk.md`
3. `.claude/todos/93bb8bd7-4d09-4f72-a6c4-54d141986d1c-agent-93bb8bd7-4d09-4f72-a6c4-54d141986d1c.json`
4. `.claude/todos/9f024137-53cf-433b-9821-37d5e53defce-agent-9f024137-53cf-433b-9821-37d5e53defce.json`
5. `.claude/todos/c927def6-4f2e-4846-8fb8-851d709ae321-agent-c927def6-4f2e-4846-8fb8-851d709ae321.json`
6. `/tmp/gopay_temp_plans_context.txt`

### 3) Historical discovery traces

1. `.codex/history.jsonl`
2. `.claude/history.jsonl`
3. `.codex/sessions/2026/02/18/rollout-2026-02-18T18-41-18-019c71d7-8fda-7153-8fbd-73dc1a747ee2.jsonl`
4. `.codex/sessions/2026/02/18/rollout-2026-02-18T23-35-26-019c72e4-dad8-7142-83b8-21fa82e1552e.jsonl`

## History Capsules (Short)

### 1) Plans

1. `.claude/plans/lovely-exploring-cerf.md`:
   Main design document for hash recovery and payment-session persistence. Establishes why return flow must converge to `/order-payment-confirmation` and why browser-history-only approaches were unreliable.
2. `.claude/plans/sparkling-waddling-chipmunk.md`:
   GTM refactor plan focused on deduplication hardening, ownership split, and verification strategy for duplicate `ec.payment` prevention.

### 2) Todos

1. `.claude/todos/93bb8bd7-4d09-4f72-a6c4-54d141986d1c-agent-93bb8bd7-4d09-4f72-a6c4-54d141986d1c.json`:
   Tracks creation and integration of `goPayPaymentSessionStorage` utility.
2. `.claude/todos/9f024137-53cf-433b-9821-37d5e53defce-agent-9f024137-53cf-433b-9821-37d5e53defce.json`:
   Parallel todo thread confirming same implementation direction (session recovery and routing safety).
3. `.claude/todos/c927def6-4f2e-4846-8fb8-851d709ae321-agent-c927def6-4f2e-4846-8fb8-851d709ae321.json`:
   Follow-up todo set validating session utility usage across entry points.

### 3) Session and chat traces

1. `.codex/sessions/2026/02/18/rollout-2026-02-18T18-41-18-019c71d7-8fda-7153-8fbd-73dc1a747ee2.jsonl`:
   Contains reasoning around duplicate `ec.payment` when transient `/order-confirmation` mount occurs before redirect.
2. `.codex/sessions/2026/02/18/rollout-2026-02-18T23-35-26-019c72e4-dad8-7142-83b8-21fa82e1552e.jsonl`:
   Captures historical decisions around `ec.payment` idempotence before the final-only emission model was adopted.
3. `.codex/history.jsonl` and `.claude/history.jsonl`:
   Long-tail rationale for rejected alternatives, test strategy, and commit split requirements.
