# Prepare backups before settings and reports
Branch: codex/mini-pr42-after-backups-20261130. Delivery: existing full PR exception; forward-only update of PR42, no main merge.
Verification: npm test, browser suites, sequential installed upgrade, release check; local synthetic data only.

## Specs
- S1: "varifica ambos y confirma cual es mejor ue entre primero, cuando lo confirmes deja ambos pr listos". Inspect current PR40/PR42 checks and overlap; recommend order from evidence and prepare them without merging main.
- S2: "si" (2026-11-30 acceptance of resuming both PRs). Preserve both existing feature scopes, unique sequential releases, and safe installed updates. This preservation is an integration invariant, not a new feature.

## Tasks
- T1 [S1] inline state + delegated map; complete: GitHub CI green on both current heads; PR40 first; six merge conflicts reproduced.
- T2 [S1,S2] inline reconciliation; complete: merge PR40 into successor of PR42, preserve backup safeguards and settings/report layout, version 2.19.3.
- T3 [S1,S2] delegated long checks + independent verifier; checking: exact combined tests, browser flows and sequential update.
- T4 [S1,S2] inline delivery; pending: forward-only PR42 publication and both ready states with dependency documented, no merge.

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
