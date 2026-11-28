# Review the Mini 2.19 integration in bounded slices

Base: public 2.19.1 `03de8b7`. Preserved exact combined candidate `975ffa8` (1,331 unit and 89 browser checks) could not start review: `lens_context_budget_exceeded`; no authority was created. Do not change it or the original staged I2E2 worktree. No push, PR, main changes, live service calls, or deployment.

- [x] S1: Reconcile grouped Más and tutorial (reference `0e5777d`), preserving 2.19.1 Comida/updater/backup. Provisional 2.19.2 preserves all published history.
- [ ] S2: Offline settings, Google and basic Reports (snapshot, navigation, CSV) in reviewed slices.
- [ ] S3: Reviewed on-screen preview and file controller, then existing tested export buttons patch.
- [ ] S4: Verify cold offline downloads and exact installed 2.19.1 upgrade, and prepare local package and main handoff.

Use approved feature branch chain, test-first where applicable and exact review transitions. Scope each candidate to the smallest useful slice; ask before larger newly introduced slices. The existing Más/tutorial size exception is not extended to other behavior. Engram mirror pending (no registered identity).

## S1 verification
- Replayed only the grouped settings and matching tutorial. Older planning documents were excluded; this file is the current record. Preserved all 12 published release entries; provisional 2.19.2 adds an S1-only entry. Build pin `2026-11-28T12:00:00.000Z`.
- Grouped unit RED (five expected failures) → GREEN 6/6. Exact unit run 1,281 passes, one existing TODO. Full browser run 67/67 (Comida, updater, tutorial, and grouped Más); explicit release check and diff checks passed.
- Evidence: `/home/ubuntu/agent-bridge/context/recovery/mini-main-slices-S1-20261128.worker/result-summary.log`. Tested code tree: `fb3c58c201ce056dd9dfd6213a01762a64a52746`; only planning documents differ after the freeze preparation.
- Native reliability review approved `ad1f3ca` and acknowledged lineage `review-0c44e8c3da3646f6`; advisory R3-001 identified a hidden repair notice when Help is open.
- R3-001 follow-up: exact browser regression RED (warning present but not visible) → GREEN (blocked and failed repair feedback visible). Comida navigation initially failed at the same assertion in both base and candidate; its preference saves asynchronously. The existing test now waits for both visible nav transitions without changing Comida behavior. Adjusted base Comida check 1/1, candidate combined settings Chromium 5/5; unit 1,281 pass, zero fail, one prior TODO.
- Follow-up evidence: `/home/ubuntu/agent-bridge/context/recovery/mini-settings-repair-status.SoQazc/` (unit, combined browser, and differential logs). The shared update status element retains its ID and live semantics; only position and matching CSS changed. Rollback: revert the follow-up commit.

## S2 verification
- Replayed the offline settings proof from `142e2ff`. Offline Chromium assertion passed on the adjusted base and exact candidate: the real active worker serves a cold offline reload, and the backup group opens and returns focus without network. Test-only; existing shell unchanged. Evidence: `mini-settings-repair-status.SoQazc/offline-settings-exact.log`.
- S1 follow-up `d565aa3` assessed medium, `under_budget`; no automatic native review for that range.
