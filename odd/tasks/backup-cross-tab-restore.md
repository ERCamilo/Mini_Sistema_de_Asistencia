# Preserve concurrent food edits during backup restore
Branch: codex/mini-pr40-review-fixes-20261130, base85db5c1. Delivery: forward-only correction for PR40 then PR42, no production merge.
Checks: node --test focused repository/wiring tests, npm test, browser backup flows with isolated synthetic state and real local locks.

## Specs
- S1: "si" accepts "¿Autorizas una nueva corrección centrada en proteger los cambios entre pestañas?". A failed attendance restore must not overwrite food edits committed by another tab before the restore acquires the food lock or after the food replacement.
- S2: Retain the previously requested readiness of both PRs: "varifica ambos y confirma cual es mejor ue entre primero, cuando lo confirmes deja ambos pr listos". Preserve the existing restore retry, raw-absence rollback, legacy numeric hours, grouped settings and report flows. Do not merge main.

## Tasks
- T1 [S1] inline; complete: reproduce snapshot-before-lock regression, capture undo state within the existing food writer lock, and condition compensation on owning the stored replacement.
- T2 [S1,S2] delegated checks + independent verifier; complete locally: actual two-tab write/restore interleavings, previous rollback/retry and release tests.
- T3 [S2] inline; checking: forward-only carry into PR42, sequential upgrade, current-head CI and readiness metadata without merge.

## Log
- L1: User "si", accepting the separate concurrency correction after the previous native review rejected its bounded correction for TV-001. The old lineage review-2f355a9e05a52f18 remains terminal escalated; do not recover, reuse, or issue another correction there.
- The previous raw snapshot was captured before waiting for food's writer lock. Compensation could restore stale bytes over a competing committed edit. Existing lock helper serializes synchronous storage reads/writes and supports Web Locks and an IndexedDB fallback.
- Risk: items1,4,5 (restore persistence, cross-tab interleavings and release readiness). Use the existing exclusive writer primitive; do not build a new locking system or claim cross-store crash atomicity.

- T1 RED: two new repository tests failed on absent owned-restore API; focused25 tests pass after implementation. Real browser reproduction against85db5c remains required. Snapshot/undo uses the existing exclusive writer lock, never a caller-supplied raw snapshot.
- Memory mirror pending: current registered identity was supplied, but the memory hook rejected writes because core runtime session resolution is unavailable. No write retry or CLI substitute.

- Functional evidence: new actual two-tab browser probe reproduces TV-001 on85db5c (concurrent committed data replaced with null) and passes unchanged on this candidate. Final unit1283/connections56/browser63 pass. Initial full browser orders/WebLocks timed out once; isolated differential onbase85db5c and unchangedcandidate bothpass, bounded unchanged full recheck63pass. Root not proven; originalfailure retained /tmp/mnpc.1WKj6U.
- Independent verification /tmp/backup-cross-tab-verify.eNeBK6 passed before-lock, after-replacement and while-undo-waits interleavings in real Chromium, including IndexedDB fallback. Rawabsence/byteidentity, no-op updates, failed replacement/compensation/retry and displayed conflict text verified. Added durable ownership-after-wait probe from verifier. No claim of cross-store crash atomicity.

- Final exact unit suite1284pass, zero failures/skips/TODOs after the verifier regression was added. Parent spot focused26pass. New work unit remains unpublished; native candidate review and PR42 carry-forward remain.

- Carried66d50d5 forward into PR42 without source conflicts. Combined exact tests1343unit/107browser/56connections plus installed66d50d5→2.19.3 preservation/offlineCSV1pass. New native review and publication/current-head CI pending. The earlier native lineage remains stopped.

- Native review of66d50d5 required compatibility with update(change,snapshot) and exact previous generic rollback guidance. Bounded correctiond71a0b6 retains both, reserves new text for named ownership conflicts, and is approved. Independent compatibility/error-path probes passed. Exact PR40unit1286/browser63/connections56 all pass.
- Final combined unit1345/connections56 and installed d71a0b6→2.19.3 proof pass. General full browser suite on this final combined candidate remains106+1 due intermittent startup-poll/orders cases, both passing bounded baseline/candidate diagnostics; no established root cause, no further local full reruns. Remote CI is a separate current-head check.
