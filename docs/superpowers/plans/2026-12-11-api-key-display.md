# Secure API Key Display Implementation Plan

> **For agentic workers:** Use executing-plans for root implementation and a scoped UI implementer. Steps use checkbox syntax. No commits/pushes; preserve the dirty workspace.

**Goal:** Display existing API keys with hide/show/copy in popup, dashboard and management, without persistent or broadcast secret data.

**Architecture:** Dedicated worker list/reveal messages return strict projections only to the requesting extension page. A shared UI widget owns short-lived plaintext within one container/account, retains its node through ordinary dashboard rerenders and scrubs on lifecycle/version change. Worker jobs join the existing workTail but its global tail must resolve to undefined, never secret payloads.

**Tech Stack:** Existing Chrome MV3, plain JavaScript and node:test/VM/DOM fixtures, no dependency or permission additions.

**Spec:** [API key design](../specs/2026-12-11-api-key-display-design.md)

## Global Constraints

- User explicitly requests hide/show and adds Copy; copy requires the key to be currently shown and uses direct-click navigator.clipboard.writeText, no clipboard read or permission.
- Plaintext never enters metadata, runtime state, account.dashboard, lastResult, logs, notifications, feedback, outgoing broadcast, title/data/ARIA fields or URLs. Rendering is textContent only.
- Auto-hide 30 seconds, blur, hidden document, pagehide, closed/collapsed/filtered-out context, account version change and Stop; invalidate pending replies first.
- Saved-account credentials and GET profile ID + key user_id/key ID checks; no production/API calls, no create/update/delete key endpoint or automation trigger.
- Version target 0.5.11 after full checks/review; baseline is delivered ZIP 0.5.10, not older Git HEAD.

## Review Focus

- Ready-to-ready reconnect and worker restart must invalidate old responses even if numeric revisions repeat: keyViewVersion includes worker-instance UUID, revision, stopGeneration.
- Global workTail/jobs cannot retain a fulfilled secret payload after UI timeout.
- Main and management cards of the same account never share a revealed key; management hidden-but-connected nodes are inactive.
- List API may already return full key values: metadata projection redacts names containing any supplied key/auth tokens and discards raw values.
- Copy must execute within the original click, cannot copy while hidden/expired/stale, and never claim to clear OS clipboard automatically.

## Fixed worker/UI contract

Public account snapshot adds `keyViewVersion: string`, a non-secret invalidation label, not authorization.

`account:keys:list` request: `{accountId, keyViewVersion, page}` where page integer 1..10000. Reply: `{ok:true, accountId, keyViewVersion, items:[{id:string,name:string,status:string}], page:number,pages:number,total:number}`. Page size fixed at 10, statuses whitelist active/inactive/quota_exhausted/expired else unknown. Name plain text <=80 chars, redacted; no raw key or partial mask.

`account:key:reveal` request: `{accountId, keyViewVersion, keyId}` where keyId a positive decimal ID string. Reply: `{ok:true,accountId,keyViewVersion,keyId,key:string}`. No accompanying state snapshot in success. Errors use existing `{ok:false,error:{code,message},state?}` only; never raw server details.

Worker accepts only existing account ready with exact current keyViewVersion. UI compares reply account/version/key with the current widget/epoch, checks context active and document visible before displaying. Unknown/malformed ID, ownership, response, empty/masked key fails closed. Key strings follow captured custom-key charset `[A-Za-z0-9_-]`, length 16..4096, no required prefix.

## Task 1 — worker credential boundary (root only)

**Files:** service-worker.js; tests/worker.test.mjs.
**Consumes:** existing authedRequest, assertCurrent, storage and scheduler; fixed contract above.
**Produces:** keyViewVersion plus list/reveal responses; all secret-free public state and normal automation preserved.

- [x] Write worker regressions: list strips plaintext/nested secrets and redacts name, paginated owned keys, detail returns only selected key, untrusted sender/path/query/invalid fields denied before requests, wrong profile/user/key ID fails, invalid/masked keys fail, Stop/remove/reconnect and queued/version-cancel drop late responses, ordinary API errors do not overwrite intent/checkpoints/lastCheckedAt, renewed session verifies owner and does not leak response; verify all storage writes/broadcasts/logs/notices.
- [x] Run `node --test --test-name-pattern="API key" tests/worker.test.mjs`; observe failures before product edits.
- [x] Add keyViewVersion and strict GET-only `/keys?page=...&page_size=10`, `/keys/:id` allowance. Add dedicated scheduler entry whose jobs/global workTail hold only void completions, with secrets only in request-owned result promise. Use current account/revision/generation checks before/after every await, controller + deadline, profile identity first; auth failures invalidate saved session through existing paths.
- [x] Rerun focused tests green, then normal worker tests. Inspect effect on queue spacing/BUSY/Stop.

## Task 2 — shared widget and three UI surfaces (UI agent only)

**Files:** create api-keys.js and tests/api-keys.test.mjs if useful; modify popup.html/js/css, dashboard.html/js/css, tests/popup.test.mjs, tests/dashboard.test.mjs. Do not change worker, manifest, package, docs or runtime allowlist (root owns).
**Consumes:** fixed messages/snapshot above; send transport accepts no state in key success.
**Produces:** API key section in popup details/main cards/manage cards; complete hide/show/copy lifecycle.

- [x] Add focused failing tests: zero requests until explicit list; metadata masked and key selection; button toggle, correct copy, copy disabled while hidden, failed copy sanitized; exact 30s timeout, blur/hidden/pagehide/collapse/close/filter/remove/version/restart cancellation; late responses dropped; same-account duplicate views isolated; ordinary balance broadcast retains same widget and timer, never extends reveal; safe long text and labels.
- [x] Run focused tests red before implementation; extend synthetic DOM/timer/clipboard fixtures only where needed.
- [x] Implement shared minimal widget/controller, direct secret transport, per-context owner+epoch and timer, no secret values in shared app state/cache or persisted collapsed state. Dispose removed views before replacing nodes, retain same node for retained account/context. Copy reads currently revealed DOM text synchronously and invokes clipboard.writeText in click; generic status only.
- [x] Run widget/popup/dashboard tests green and report exact test count, files, known limits. Do not format unrelated files or overwrite root edits.

## Task 3 — integration, review, release (root)

**Files:** manifest/package/README; tools/runtime-files.mjs + release tests/check/package as necessary; docs/QA.md; AGENTS.md; release verifier scratch.
**Consumes:** passing worker/UI contracts and exact scoped changes.
**Produces:** reviewed ZIP 0.5.11 with evidence.

- [x] Add shared widget to runtime allowlist/HTML and include syntax/package checks; update 0.5.11 versions/docs and record user-requested Copy accurately.
- [x] Review all final runtime diffs against ZIP 0.5.10; get independent worker/UI security review and fix concrete findings with regressions.
- [x] Run `npm test`, `npm run check`, `git diff --check`; collect output and ensure all tests pass after final code changes.
- [x] Run `npm run package`; independently verify allowlist/CRC/exact source bytes/version/unchanged permissions/no fixture secrets; log SHA/size in QA and preserve baseline.
- [x] Self-evaluate, present ZIP, finish todos/goal; explain how to update and use Show→Copy, 30s and clipboard boundary. Native Chrome/API validation is unverified unless actually run.

Self-review: all spec requirements assigned; worker/UI field names fixed; one shared module avoids duplicated secret lifecycle. Permission-free direct-click copy and void scheduler completion are deliberate safeguards; no additional product feature is planned.
