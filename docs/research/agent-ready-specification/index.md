# Agent Ready Specification

This section is for high-complexity functional specifications where:

1. behavior is spread across frontend, backend, tests, and analytics,
2. important decisions are not obvious from code alone,
3. rejected approaches and trade-offs must be preserved for future iterations.

This section is intentionally kept outside `docs/navigation.yml` so it is not presented as end-user documentation.

## Agent Workflow Optimizer Baseline (2026-02-19)

Maturity: M2  
Confidence: Medium

Findings:

1. We already have strong domain specs and regression tests, but the hierarchy (`oracle -> reference model -> conformance -> rationale`) is not explicitly encoded in one place.
2. Invariants exist, but enforcement mapping is incomplete for some items (for example UI retry visibility from order detail pages).
3. There is no dedicated harness/eval dataset layer yet, only test suites.

Mode: Retrofit

Planned edits:

1. Add explicit precedence + hierarchy policy for this section.
2. Require executable invariant enforcement mapping in each spec.
3. Standardize iteration protocol blocks for future agent work.

Verification plan:

1. Ensure each active spec includes precedence, hierarchy, invariants, conformance mapping, and drift policy.
2. Ensure each invariant is either enforced (tests/assertions) or explicitly marked as a gap.

Remaining gaps:

1. No standalone harness/evaluation dataset with `REQ/CTX/CODE` failure tags yet.
2. No repo-wide architecture contract file (`ARCHITECTURE.md`) bound to this section.

## Precedence Policy

1. Canonical spec in this section (domain source of truth).
2. Executable conformance tests listed in that spec.
3. Current code implementation.
4. Historical logs/plans/todos (non-normative unless promoted into the canonical spec).

## Required Blocks for Every New Spec

Each specification in this section must contain:

1. Functional contract (what must happen),
2. Invariants (what must never break),
3. Invariant enforcement mapping (which test/assertion enforces each invariant),
4. Spec hierarchy (`external oracle`, `reference model`, `conformance suite`, `rationale`),
5. Event contract (if analytics is involved),
6. Decision log (including dead ends),
7. Verification gates and drift policy,
8. Test checklist,
9. Source map with exact file references.

## Required Iteration Protocol

Before edits, include:

```md
Goal:
Scope:
Non-goals:
Invariants:
Acceptance:
```

Bug-fix loop sequence:

1. Reproduce
2. Fix (minimal scope)
3. Guard (test/scenario)
4. Verify
5. Document (spec + source map + rationale if behavior changed)

Conformance gates before completion:

1. Targeted tests for touched invariants.
2. Relevant static/type checks.
3. Relevant conformance suite (unit/integration/e2e).
4. Spec update in the same iteration when behavior contract changes.

Current specs:

1. `gopay-gateway-and-ec-payment-flow.md`
