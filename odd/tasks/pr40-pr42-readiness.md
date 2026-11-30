# Prepare backups before settings and reports
Branch: codex/mini-pr42-after-backups-20261130. Delivery: existing full PR exception; forward-only update of PR42, no main merge.
Verification: npm test, browser suites, sequential installed upgrade, release check; local synthetic data only.

## Specs
- S1: "varifica ambos y confirma cual es mejor ue entre primero, cuando lo confirmes deja ambos pr listos". Inspect current PR40/PR42 checks and overlap; recommend order from evidence and prepare them without merging main.
- S2: "si" (2026-11-30 acceptance of resuming both PRs). Preserve both existing feature scopes, unique sequential releases, and safe installed updates. This preservation is an integration invariant, not a new feature.

## Tasks
- T1 [S1] inline state + delegated map; complete: GitHub CI green on both current heads; PR40 first; six merge conflicts reproduced.
- T2 [S1,S2] inline reconciliation; complete: merge PR40 into successor of PR42, preserve backup safeguards and settings/report layout, version 2.19.3.
- T3 [S1,S2] delegated long checks + independent verifier; partial: exact combined tests, browser flows and sequential update.
- T4 [S1,S2] inline delivery; blocked: forward-only PR42 publication and both ready states with dependency documented, no merge.

## Log
- L1: "varifica ambos y confirma cual es mejor ue entre primero, cuando lo confirmes deja ambos pr listos".
- L2: "si" (2026-11-30).
- Verified main 03de8b7; PR40 819cf38 and PR42 69cc60e both open drafts, mergeable with main and two successful CI jobs each. Combining branches exits1 with six conflicts. First explorer incorrectly counted legacy merge-tree markers; parent reproduced modern merge-tree exit1 and explorer corrected the report.
- Reason: backups protects persisted data, is the earlier release entry, and is narrower; preserve it as 2.19.2, then settings/reports 2.19.3. No authorization to merge main. Risk items1,5: restore integrity and release/cache integration. Existing original worktrees unchanged.
- Engram mirror pending: host has not confirmed runtime registration; agent-attributed writes prohibited.

- T2: new grouped-backup integration test RED on69cc60e, GREEN after resolved settings markup retains PR40 download/status/restore controls. Six conflicts resolved: source index combines settings layout with all auto-merged PR40 restore logic; history keeps 2.19.2 backup notes and 2.19.3 settings notes. Generated release/build/cache normalized with MINI_BUILD_TIME=2026-11-30T02:30:00.000Z.
- T3: npm test1337/1337 (no prior TODO remains after PR40); full browser107/107; connections54/54; installed819cf38 (2.19.2)→exact combined2.19.3 preserves employees, attendance, Comida/theme and offline CSV. Logs /tmp/mnpc.JNqUXD. First environment run lacked local compiler; authorized existing dependency link fixed it. One worker command omitted supplied private-turn fixture env, corrected and recorded.
- Combined connections initial failures exposed stale PR40 helper using old tab and repeated backup-category navigation; fixed helper using native grouped category and already-open guard. Native RTC initially failed under DNS-lockdown/mDNS setup on both exact PR40 baseline and candidate. Scratch wrapper disables only WebRTC mDNS obfuscation, retains DNS/HTTP/WebSocket restrictions and no ICE servers; real multi-chunk native transfer and full54 cases pass, no app networking policy changed.
- Independent verifier and native candidate assessment remain before publishing. Original PR heads still unchanged.

- Native review granted by user "1". Lineage review-2f355a9e05a52f18 found food-after-attendance persistence and legacy numeric-hours rejection. One bounded correction: PR40 local85db5c and combinedPR42 local3674164. Tests1340unit/107browser/55connections and actual installed85db5c→2.19.3 passed, no TODO. Independent limited recheck passed the reported issues.
- Native targeted validation cleared original R1/R3/R4 but rejected the correction for NEW regressionTV-001: food snapshot is captured before acquiring its repository lock, so compensation after attendance failure can discard a newer edit committed by another tab while waiting. Lineage terminal escalated, store_revision sha256:ac626a970b38e88464455616b91e474032ed13e711d769702e0aca5e832ed219. No native approval or acknowledgement. Do not auto-restart or perform another correction in this transaction.
- STOP DELIVERY:85db5c and3674164 contain the unresolved concurrency regression and MUST NOT be published as ready. Remote PR40 remains819cf38, PR42 remains69cc60e; neither PR nor main was mutated during this attempt. Human disposition needed for a new separately scoped concurrency correction; retain original commits and all evidence. Baseline mixed-store crash atomicity remains a follow-up, not solved by ordering.
- Memory mirror remains pending, runtime registration is unavailable and agent-attributed writes are prohibited.

- User explicitly authorized a new separate cross-tab correction with "si" after the terminal escalation. Work unit66d50d5 on PR40base85db5c snapshots within food's existing writer lock and conditionally compensates only its own replacement. Independent real two-tab/IndexedDB fallback probes pass. This supersedes the delivery warning for new successors only;85db5c and3674164 remain historical rejected candidates, never publish them as final. Old native lineage remains escalated and is not reused.
- Exact corrected combined tree:1343unit,107browser,56connections,1 real installed66d50d5/2.19.2→2.19.3 preservation+offlineCSV all pass withoutskips/TODO. Logs /tmp/mnpc.JbOw33. Parentfocused27pass. New-unit native review and remote publication/current-head CI remain pending; no readiness claim yet.

- Final PR40runtime d71a0b6: native new-unit review6ad6c126c4f61463 approved after one compatibility/error-guidance correction. Validator approved the correction; subsequent exact acknowledgement reported already acknowledged/burned, so no further lifecycle operation was performed. This is not a new approval of the old escalated lineage.
- Final combined code carries d71a0b6 unchanged in food modules and restore flow. Unit1345, connections56, installed d71a0b6/2.19.2→2.19.3 preservation+offlineCSV1 passed. Parentfocused29pass. General browser suite had two distinct intermittent failures on separate runs:106+1 early localDbReady ReferenceError;106+1 existing WebLocks orders timeout. Isolated exactbase/candidate tests and bounded paired paralleldiagnostic each passed; rootunconfirmed. Do not describe the final general suite as107green. Previous exact84337 and standalone d71 suites were green, but do not substitute them for this candidate.
- Required remote CI and review-readiness metadata pending; no merge authorized. Keep the local general-browser intermittence disclosed in PR42.
