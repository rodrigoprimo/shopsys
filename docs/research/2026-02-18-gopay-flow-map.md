# GoPay flow map (non-normative companion)

## Metadata

- Status: Active flow map
- Last updated: 2026-02-26
- Normative source of truth: `docs/research/agent-ready-specification/gopay-gateway-and-ec-payment-flow.md`

## Document roles (single source policy)

1. `docs/research/agent-ready-specification/gopay-gateway-and-ec-payment-flow.md` is the only normative spec.
2. This file is a navigation map only (routes, transitions, code pointers).
3. This file must not duplicate invariants, enforcement matrix, gap-remediation plan, or test checklist.
4. If there is any contradiction, the normative spec wins.

## Quick links to normative sections

- Invariants: `gopay-gateway-and-ec-payment-flow.md` -> `## Invariants`
- Enforcement: `gopay-gateway-and-ec-payment-flow.md` -> `## Invariant Enforcement Matrix`
- Gap closure plan: `gopay-gateway-and-ec-payment-flow.md` -> `## Gap Remediation Plan`
- Completion gates: `gopay-gateway-and-ec-payment-flow.md` -> `## Drift Gates and Completion Criteria`
- Test scope: `gopay-gateway-and-ec-payment-flow.md` -> `## Test Checklist`

## Current flow summary (map only)

1. GoPay return converges to `/order-payment-confirmation`; `/order-confirmation` is fallback/redirect helper.
2. Payment status is resolved in confirmation flow via `UpdatePaymentStatus`.
3. Retry from order detail pages stays on current detail route.
4. Checkout stale-step recovery uses `goPayPaymentSession` and redirects to payment confirmation when session is valid.

## Code map

Frontend (critical files):

- `project-base/storefront/pages/order-confirmation.tsx`
- `project-base/storefront/pages/order-payment-confirmation.tsx`
- `project-base/storefront/components/Pages/Order/PaymentConfirmation/Gateways/GoPayGateway.tsx`
- `project-base/storefront/components/Pages/Order/PaymentConfirmation/paymentConfirmationUtils.ts`
- `project-base/storefront/components/PaymentsInOrderSelect/PaymentsInOrderSelect.tsx`
- `project-base/storefront/components/PaymentsInOrderSelect/paymentInOrderSelectUtils.ts`
- `project-base/storefront/components/Pages/Customer/OrderDetail/OrderDetailBasicInfo.tsx`
- `project-base/storefront/gtm/utils/gtmPaymentEventLocalStorage.ts`
- `project-base/storefront/gtm/utils/gtmPaymentEventDedup.ts`
- `project-base/storefront/utils/goPayPaymentSessionStorage.ts`

Backend (critical files):

- `packages/framework/src/Model/GoPay/GoPayOrderMapper.php`
- `packages/frontend-api/src/Model/Mutation/Payment/PaymentMutation.php`
- `packages/frontend-api/src/Model/Resolver/Order/OrderSentPageContentQuery.php`
- `packages/framework/src/Model/Order/Order.php`
- `packages/framework/src/Model/Payment/Transaction/PaymentTransaction.php`
- `packages/framework/src/Controller/Front/PaymentStatusNotifyController.php`

Routes:

- `project-base/storefront/config/routes.ts`

## Route and transition map

### 1) `/order-confirmation`

Entry points:

- from order creation with query params (`orderUuid`, `orderEmail`, `orderPaymentType`, optional `orderUrlHash`)

Key behavior:

- when `orderPaymentType === GoPay` and matching `goPayPaymentSession` exists, route is replaced to `/order-payment-confirmation` with validity hash params
- when order exists and GoPay, `GoPayGateway` is rendered with repeat-payment action
- max transaction reached branch renders fallback text/link to order detail

### 2) `/order-payment-confirmation`

Entry points:

- GoPay `return_url` (server-generated)
- redirect from `/order-confirmation` using saved session
- non-3DS inline checkout completion redirect in `GoPayGateway`

Key behavior:

- if validity hash is missing, page attempts one-time recovery from `goPayPaymentSession` and rewrites URL
- empty `orderUrlHash` query value is sanitized out to avoid guest lookup failures
- `useUpdatePaymentStatus` drives backend status refresh and performs bounded retries while status is still `InProcess`
- UI branch by payment content status:
    - `InProcess`: in-process content + optional reopen instruction button
    - `Failed`: payment retry/change UI (`PaymentsInOrderSelect`)
    - `Successful`: success content + registration after order

### 3) `/order-detail/:urlHash` (public)

Entry points:

- direct URL from order confirmation links, emails, or return flow navigation

Key behavior:

- when `order.hasExternalPayment && !order.isPaid && !order.hasPaymentInProcess`, page shows payment-failed block and `PaymentsInOrderSelect`
- retry flow on this page uses `goPayCheckoutCompletionBehavior="stayOnCurrentPage"`

### 4) `/customer/order-detail`

Entry points:

- logged-in customer order detail by `orderNumber`

Key behavior:

- same not-paid branch as public detail page (`PaymentsInOrderSelect` with stay-on-current-page behavior)

## State machine (normalized)

- S0: Order created, GoPay selected, unpaid
- S1: `PayOrder` called, pending GTM + GoPay session stored, gateway opened
- S2: User returns to confirmation flow (`/order-confirmation` or `/order-payment-confirmation`)
- S3a: Payment successful
- S3b: Payment in process
- S3c: Payment failed/canceled/not paid
- S4: Max transaction count reached (retry blocked)

## Runtime data map

`gtmPendingPayment`:

- set after successful `PayOrder` setup creation
- removed on terminal final payment event or gateway init errors

`goPayPaymentSession`:

- set when `PayOrder` returns validity hash (without persisting order email in session)
- read in `/order-confirmation`, `/order-payment-confirmation`, and gateway completion redirect helpers
- consumed by recovery paths and removed after terminal payment status handling

Inline GoPay callback handling:

- same-origin callback URL (for example `Back to shop`) is treated as explicit storefront return and triggers direct navigation out of inline redirect state

## Operational test workflow

1. For exact required scenarios and auth parity, follow the normative `Test Checklist`.
2. For iframe-touching changes, follow normative completion gate requiring review-branch verification with real iframe behavior.
3. Local-only verification is not sufficient for sign-off of iframe-flow changes.

## Maintenance rules

1. Update this flow map when route topology, component ownership, or data-path mapping changes.
2. Update the normative spec when behavior contract, invariants, tests, or completion gates change.
3. Do not copy invariant text into this file; reference the normative spec sections instead.
