# Post-Migration Cleanup Bugfix Design

## Overview

FLAPS ships a React 19 + TypeScript client built only from Jetstream 5.4.1 components, but the tree still carries leftovers from the vanilla client (bugfix.md 1.1–1.12). These include comments that describe deleted files or contradict the code, code with no effect, redundant logic, a users table keyed by position, three property tests that check copies of deleted wiring instead of `RoomController`, stale docs and an obsolete spec. Users see none of it. Maintainers get misleading comments and docs, and Properties 6, 10 and 11 of `create-join-flow-overhaul` are never checked against shipped code.

The fix is a behavior-preserving cleanup inside the existing files. It starts from a committed tree and runs in six steps ordered by risk: comments; docs and the obsolete spec; dead code; redundant logic; users-table keys; the test re-pointing. The full gate runs after every step. UI, protocol, storage, timers, toasts, report HTML, console output and file layout stay as they are. `RoomController.ts` and `server.js` stay single modules, and no dependency changes. Real bugs go into a new known-issues section of `docs/react-migration-plan.md` and are not fixed. Probes run while writing this design found three bugs beyond the three the requirements review listed (K4, K5 and K6 under Known Issues).

| Topic | Decision |
| --- | --- |
| 2.8, reconnect test | Keep "a connect from any state other than DISCONNECTED leaves the session state unchanged"; drop "emits nothing" (user decision). |
| 2.8, bootstrap test | Keep "emits nothing" only for fresh participant links and the home page; a fresh facilitator link asserts only "enters INITIAL" (user decision, asked during design). bugfix.md 1.8 and 2.8 now state both outcomes. |
| Session-state accessor | Add a read-only `RoomController.getSessionState()`. The 2.7 condition holds (Decisions, D2). |
| Where the re-pointed tests run | `client/src/test/*.pbt.test.ts`, jsdom, the harness fake socket, no React render. |
| Generator domain | Only storage states FLAPS writes, minus the states that hit K4, K5 or K6. Each test names the inputs it leaves out. |

Line numbers refer to the tree reviewed for this spec. They hold if the user commits that tree unchanged; otherwise locate each spot by its text.

## Glossary

- **Bug_Condition (C)**: an artifact of the tracked tree (a comment, a code element, a test, a doc row or a spec folder) that has one of the defects 1.1–1.12.
- **Property (P)**: the state that 2.1–2.12 require of that artifact after the fix (`expectedBehavior` under Correctness Properties).
- **Preservation**: the runtime behavior that must not change (3.1–3.16).
- **F, F'**: the tree at the base commit, and the tree after the cleanup.
- **Base commit**: `HEAD` when Step 0 passes. Every "before" comparison reads it with `git show <base>:<path>`.
- **Mirror test**: `public/tests/bootstrap.pbt.test.js`, `join-guard.pbt.test.js` or `reconnect-payload.pbt.test.js`. Each rebuilds deleted wiring (`bootstrap()`, `attemptJoin()`, `reconnect()`) from the pure modules and never imports `RoomController`.
- **Re-pointed test**: the replacement for a mirror test, in `client/src/test/`, which drives the shipped `RoomController`.
- **Session state**: the state of the session machine inside `RoomController`: `INITIAL`, `CREATING`, `JOINING`, `JOINED`, `DISCONNECTED` or `RESUMING`.
- **Load**: what `client/src/main.tsx` does on page load: `new RoomController({ socket })`, then `start()` on a URL and storage, then the socket's `connect` event.
- **Tab**: one `sessionStorage`. localStorage is shared by every tab of the origin.
- **Stored session for room R**: the sessionStorage keys that `saveJoinedState` (RoomController.ts:374) writes after a join or create in the tab: `flaps_joined_R = 'true'`, `flaps_room_id = R` and a non-blank `flaps_user_name`.
- **Fresh load**: a load with no `flaps_joined_<ROOM>` flag in either store for the URL's room.
- **Gate**: `npm run typecheck` exits 0, `npm test` passes, `npm run build` succeeds and `npm run e2e` passes.
- **Scratch copy**: a throwaway copy of the repo outside the workspace (for example `/tmp/flaps-scratch`, with `node_modules` symlinked) for mutation and differential checks. Nothing in it is copied back or committed.
- **Known issue (K1–K6)**: a real bug recorded in the new section 10 of `docs/react-migration-plan.md` and left as it is.
- **`handleConnect`** (RoomController.ts:581): the `connect` handler. It dispatches `RECONNECT_ATTEMPT` only from DISCONNECTED, re-emits `room:join` for a facilitator link, and otherwise calls `handleParticipantReconnection` (:529), which re-emits only when the tab holds a stored session for the URL's room.
- **`splitUsers`** (derive.ts:99): splits the `room:state` users record into facilitators and voters, each sorted by name. Today it drops each user's record key.

## Bug Details

### Bug Condition

The defects sit in artifacts, not in runtime behavior: a comment, a field or a test can be wrong while every user-visible behavior is right. The condition therefore ranges over artifacts at the base commit.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X, an artifact of the tracked tree at the base commit
  OUTPUT: boolean

  RETURN (X.kind = comment AND (namesDeletedFileAsCurrent(X)   // public/app.js, index.html, styles.css, public/tests/app.unit.test.js
                                OR citesDecisionId(X)           // A4, A8, A9: defined only in untracked .agents/ notes
                                OR contradictsCode(X)
                                OR isEslintDirective(X)))       // package.json has no ESLint
      OR (X.kind = code AND NOT hasObservableEffect(X))         // no input changes what users, the server, storage or the console see
      OR (X.kind = code AND (computesValueTwice(X) OR guardCannotFail(X) OR repeatsNamedConstant(X)))
      OR (X = users-table row key AND X.keyedBy = position)
      OR (X.kind = propertyTest AND claimsPropertyOf(X, RoomController) AND NOT imports(X, RoomController))
      OR (X.kind = docRow AND contradictsCode(X))
      OR (X = '.kiro/specs/codebase-housekeeping/')
      OR (X.kind = realBug AND NOT recordedInKnownIssues(X))
END FUNCTION
```

Not in C:
- Comments that map a retained spec's wording onto the React UI: `revote-ui.pbt.test.tsx:33-46`, `delete-finalized-ui.pbt.test.tsx:18-40`, `delete-finalized-ui.unit.test.tsx:115-117` and `app.exploration.test.tsx:87`.
- "fall back to the legacy method" at RoomController.ts:933. `execCommand` is a legacy API.
- Code that some input still reaches, such as the localStorage `flaps_joined_<ROOM>` read in `hasStoredJoinedSession`. Only its comment is in C.

### Examples

- `client/src/room/socket.ts:4` documents its options as "same options as app.js". `public/app.js` was deleted in 6cb6fcb. Expected: the comment states the options.
- `public/session-identity.js:6-7` says the clientId is persisted to localStorage. `getClientId` stores it in sessionStorage, per tab. Expected: the header says sessionStorage.
- `server.js:717-721` says the re-vote handler skips `checkRateLimit` "matching every sibling story-queue handler", but `storyQueue:add` and `storyQueue:edit` call it (server.js:608, :632). Expected: the comment names the siblings that skip it.
- `UsersPanel.tsx:28-31` keys rows `voter-0`, `voter-1`. When Al joins a room with Bob and Cy, React reuses Bob's `tr` node for Al. Expected: Bob keeps his node, and the element ids stay `user-voter-0`, `-1` and `-2` in name order.
- With the `RECONNECT_ATTEMPT` dispatch removed from `handleConnect`, `reconnect-payload.pbt.test.js` still passes, because it imports only `session-machine.js` and `session-identity.js`. Expected: the re-pointed test fails.
- `docs/react-migration-plan.md:55` maps the final points to `SegmentedControl`. `VotePanel.tsx:99` renders `ToggleButtonGroup label="Select final points"`. Expected: the row names ToggleButtonGroup and its props.
- Edge case outside C: `hasStoredJoinedSession` (RoomController.ts:406) reads a localStorage flag that FLAPS no longer writes. An older build may have left one, so the read stays. Its comment says "then the legacy sessionStorage flag", which has the stores backwards, so the comment is in C.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- The rendered UI at every breakpoint: text, accessible names, element ids (including `user-facilitator-<i>` and `user-voter-<i>` on users-table rows), visibility and enabled states (3.1).
- Socket.IO event names, payload shapes, acknowledgements and emit order; HTTP routes, static serving of `dist/` and response headers (3.2).
- `flaps_*` keys, stores and values, including the localStorage-then-sessionStorage read of `flaps_joined_<ROOM>` (3.3), and the `.rooms-state.json` shape (3.4).
- Toast strings and kinds, the 4 s display and 4.3 s drop, the 5 s create and join timeouts, the 2 s "Reconnected" pill and the 100 ms name-focus request (3.5).
- Report HTML for the same queue, metadata and asset base (3.6), console warnings and errors (3.7), and the exports of `server.js` and the `public/` modules (3.8).
- File layout apart from the three moved tests and the deleted spec (3.9), Jetstream usage (3.10), every passing test and traceability tag (3.11), the gate (3.12) and the lockfile (3.13).
- The user's uncommitted work (3.14), the behavior on every known-issue trigger (3.15), and the retained specs and `.agents/` (3.16).

**Scope:**
No runtime input is in C, so for every runtime input the fixed code behaves as the original. One internal difference is allowed: after the key change, React keeps a user's own row node across broadcasts. The DOM after each broadcast is identical. This includes:
- create, join, vote, reveal, clear, finalize, re-vote, edit, delete, export and share, in any order
- the `connect`, `disconnect`, `connect_error`, `error`, `reconnect_failed`, `room:created` and `room:state` events
- the `visibilitychange`, `pageshow` and `pagehide` page events
- loads with any storage state, including flags left by older builds, and every timer expiry

## Hypothesized Root Cause

1. **Comments moved with the code.** 0afea8c ported `public/app.js` into `RoomController`, `derive.ts` and `exportQueue.ts`, and the comments kept their app.js names ("port of public/app.js", "app.js calculateVoteStats"). 6cb6fcb deleted `app.js`, `index.html` and `styles.css` (3,487 lines) without a comment sweep.

2. **Decision ids point at untracked notes.** A4, A8 and A9 are defined only in `.agents/tasks/flaps-react-migration/plan.md`, which `.git/info/exclude` keeps out of git. 315b295 added the A8 comment.

3. **Facts changed after the comments were written.** The clientId moved to sessionStorage (`create-join-flow-overhaul` Requirement 5), the disconnect grace period grew from about 45 s to 1 hour, `useFitZoom` moved the zoom to `.flaps-fit`, and the expanded logo grew to 136 px. The nearby comments kept the old facts.

4. **Dead and defensive code was ported as is.** In the last `public/app.js` (6cb6fcb^):
   - `isReconnecting` (added in 8f41e73) was already written and never read.
   - The `pagehide` handler already did nothing in either branch. The `session-persistence-on-tab-inactive` fix added it only to record that leaving needs no client action.
   - The `!socket ||` and `socket &&` guards already sat around a `const socket = io(...)` that always exists.
   
   `ariaRowLabel` was added in the port on the assumption that it names the row. ESLint comments date from the initial commit (a89595e), but the repo has never installed ESLint.

5. **Nothing broke the mirror tests.** They rebuild the wiring from pure modules and never imported `app.js`, so the cutover left them green and the test rewrite skipped them.

6. **The plan was patched row by row.** Sections 4 and 9 were written before the UI and updated per change, so removed elements kept their rows and new ones (logos, deck wrappers, panel borders) never got one.

7. **The key came from a loop index.** 315b295 ported `renderUsers` with `facilitator-${i}` keys, since `splitUsers` returns users without their record keys.

## Correctness Properties

**Formal Specification:**
```
FUNCTION expectedBehavior(X, X')
  INPUT: X, an artifact where isBugCondition(X) holds
         X', the same artifact after the cleanup (absent when the cleanup deletes it)
  OUTPUT: boolean

  CASE X.kind OF
    comment:      RETURN X' absent
                         OR (describesOnlyExisting(X') AND matchesCode(X') AND NOT isEslintDirective(X'))
    code:         RETURN X' absent
                         OR (computesEachValueOnce(X') AND everyGuardCanFail(X') AND usesOneNamedConstant(X'))
    rowKey:       RETURN X'.keyedBy = userId
                         AND rowElementIds(X') = rowElementIds(X) AND rowOrder(X') = rowOrder(X)
                         AND rowContent(X') = rowContent(X) AND accessibleNames(X') = accessibleNames(X)
    propertyTest: RETURN drives(X', RoomController) AND keepsPropertyClaims(X', X) AND sameTags(X', X)
                         AND runsPerProperty(X') >= 100 AND usesEnvironmentStorage(X')
                         AND failsWhenBroken(X', behaviorGuardedBy(X))
    docRow:       RETURN matchesCode(X')
    obsoleteSpec: RETURN X' absent
    realBug:      RETURN listedInKnownIssues(X) AND behaviorUnchanged(X)
  END CASE
END FUNCTION
```

Property 1: Bug Condition - Leftovers removed and properties checked against RoomController

_For any_ artifact where the bug condition holds (isBugCondition returns true), the cleaned tree SHALL satisfy expectedBehavior: comments describe only existing code and match it, no ESLint directive remains, code without an observable effect is gone, each value is computed once with no guard that cannot fail, users-table rows are keyed by user id while their element ids, order, content and accessible names stay the same, the three re-pointed tests check Properties 6, 10 and 11 of `create-join-flow-overhaul` against `RoomController` and fail when the behavior they guard is broken, the plan and README match the code, `codebase-housekeeping` is gone, and every real bug found is listed as a known issue.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12**

Property 2: Preservation - Runtime behavior unchanged

_For any_ runtime input where the bug condition does NOT hold (a user action, socket event, page lifecycle event, storage state or timer expiry), the fixed code SHALL produce the same result as the original code, preserving the rendered DOM, the emitted messages and their order, storage writes, URL changes, toasts, timers, report HTML and console diagnostics, the server's handling and persisted state, the exports, the file layout apart from the moved tests and the deleted spec, and every passing test.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 3.16**

## Fix Implementation

### Working Rules

1. **Start only from a committed tree.** Step 0 runs `git status --porcelain -- . ':(exclude).kiro/specs/post-migration-cleanup'`. The tree is clean only if this prints nothing. `.agents/` never shows (it is listed in `.git/info/exclude`), and `dist/`, `test-results/` and `.rooms-state.json` are gitignored. Today the command lists 27 paths (23 modified, 4 untracked). If it lists anything, stop, show the paths and ask the user to commit them. Never commit, stash, discard or stage the user's changes.
2. **Leave every change for review.** Use file edits and deletions only. Run no git command that writes (`add`, `mv`, `rm`, `commit`, `stash`, `reset`, `checkout`, `restore`, `clean`). The user reviews `git status` and `git diff` at the end.
3. **Run the gate after every step**, in this order: `npm run typecheck`, `npm test`, `npm run build`, then `ROOMS_STATE_FILE="$(mktemp -d)/rooms-state.json" npm run e2e`. The variable keeps the e2e server (port 3100, installed Chrome, two browser contexts) from overwriting the user's `.rooms-state.json`. Playwright 1.65.2 passes the shell environment to its `webServer`, `server.js:208` reads the variable, and a missing file means a fresh start.
4. **On a failure, stop inside the step.** Fix or undo only that step's edit, then rerun the gate. Never touch a file the step does not list.
5. **Jetstream:** the cleanup adds no Jetstream usage. Doc rows name only components and props the code already uses, checked against `.kiro/jetstream-manifest.json` (5.4.1), with the installed `node_modules/@jetstream/*` type declarations as the final authority.
6. Do not edit the other specs or `.agents/`.

### Changes Required

| Step | Scope | Requirements | Guarded by |
| --- | --- | --- | --- |
| 0 | Preconditions and baseline | 3.14 | clean-tree check; baseline gate |
| 1 | Comments only | 2.1, 2.2 | comment-only check; gate |
| 2 | Plan, README, obsolete spec, known-issue comments | 2.9, 2.10, 2.11, 2.12 | doc checklist; comment-only check for code files; gate |
| 3 | Dead code, ESLint directives, `any` types | 2.3, 2.4 | tests listed in Step 3; differentials D-1 and D-2; gate |
| 4 | Redundant logic | 2.5 | tests listed in Step 4; differential D-1; gate |
| 5 | Users-table keys | 2.6 | new Board key test; derive test; differential D-3; gate |
| 6 | Re-point the three property tests | 2.7, 2.8 | the three new tests; mutation checks; inventory count; gate |
| 7 | Final gate and handoff | 3.12 | gate; static greps; diff review |

#### Step 0: Preconditions and Baseline

- Run the clean-tree check (Working Rules, rule 1). Stop if it lists anything.
- Record `git rev-parse HEAD` as the base commit.
- Run the gate and record the `npm test` counts. The reviewed tree gives 30 files and 252 tests in about 42 s. If the committed tree gives other numbers, use those as the baseline and say so in the report.
- Save the `dist/` hash list outside the repo, for example `(cd dist && find . -type f | sort | xargs shasum) > "$TMPDIR/flaps-dist-base.txt"`.

#### Step 1: Comments

Only comment text changes; JSX and CSS comments count. The three mirror tests are left alone because Step 6 deletes them.

**Client app code:**

| Location | Today | Change |
| --- | --- | --- |
| `client/src/main.tsx:8` | "(decision A4)" | "Created and started once, outside React, so StrictMode never doubles the socket." (the reason `App.tsx:8` gives) |
| `client/src/room/socket.ts:4` | "same options as app.js" | State the options: WebSocket first, then polling, no credentials. |
| `client/src/room/constants.ts:2-4`, `:12` | order "of the old public/index.html selector"; "(app.js)" | Superseded: the emoji list now comes from `unicode-emoji-json`, shared with `ALLOWED_EMOJIS` in server.js; drop "(app.js)". |
| `RoomController.ts:1-21` | "port of public/app.js"; order "follows app.js"; map of app.js DOM writes | Say what the controller owns and publishes. Keep the order-of-operations rule and its two examples as this file's own rule. Replace the DOM map with the two helper rules it encodes: `render()` ends any loading display, and `setLoading(key, false)` re-enables the control. |
| `RoomController.ts:133`, `:163`, `:218`, `:284`, `:327` | app.js and DOM names | "Working flags kept out of the snapshot"; "Room id and moderator key from the URL"; "Runs the page-load sequence ..."; section titles "snapshot helpers" and "storage". |
| `RoomController.ts:302`, `:314`, `:340` (`:302` and `:340` found during design) | "btn.disabled = false ..."; "app.js removes the toast element ..."; "A select only takes ..." | "Ending the loading state re-enables the control."; "Drop the toast from state 300 ms after its 4 s display ends."; "Only an offered emoji is kept; any other stored value selects none." |
| `RoomController.ts:405` | "Local storage first, then the legacy sessionStorage flag." | FLAPS writes this flag to sessionStorage. A localStorage flag can only come from an older build, and it is still read first. Step 2 adds the K5 note. |
| `client/src/room/derive.ts:2,14,52,75,98,115,129,136,149,161` | "app.js <function>" prefixes | Drop the prefixes and keep the descriptions. At :161 keep the reason: only null and undefined count as not finalized here. |
| `client/src/export/exportQueue.ts:2-5` | "moved from public/app.js" | Drop the phrase and keep the inline-CSS reason. |
| `RoomBar.tsx:14`, `VotePanel.tsx:17`, `UsersPanel.tsx:19`, `StoryEditForm.tsx:7`, `StoryCard.tsx:21`, `AppFooter.tsx:3`, `useJiraField.ts:12`, `AppShell.tsx:30`, `Board.tsx:9` | app.js, index.html or decision-id parentheticals | Drop the parenthetical and keep the rest. |
| `AppShell.tsx:42` | "Jetstream spacing token" | "Jetstream spacing utility class" |
| `AppShell.tsx:79-81` | "(plan A9: a plain label)" | "The current crumb does not navigate; its href is the full current URL, so it keeps the facilitator's `?mod=` key." |
| `VotePanel.tsx:36-44`, `client/src/styles/app.css:44-50` | page zoom "set on .flaps-main" | The page zoom is on `.flaps-fit` (`--flaps-zoom`). |
| `client/src/styles/app.css:53-58` | "the 125px expanded logo" | 136px, the size `AppShell.tsx:46-47` renders. |

**Shared modules and server:**

| Location | Today | Change |
| --- | --- | --- |
| `public/session-identity.js:4-13` | identity in localStorage; "`public/app.js` wires it" | The per-tab clientId lives in sessionStorage and the remembered name and emoji in localStorage; every storage access goes through the safe wrappers; `RoomController` wires the module to the socket. |
| `public/session-identity.js:226` | "durable per-browser identity" | "per-tab identity" |
| `public/session-machine.js:7-8` | "lets `public/app.js` remain a thin wiring layer" | "lets `RoomController` wire it to the socket and the UI" |
| `public/session-machine.js:127` | Join "styled green" | Drop "and styled green". RoomBar renders the button with `buttonType="primary"`. |
| `public/session-machine.js:166-167` | the task 2.1 note | Delete it. |
| `public/story-revote.js:11-14` | "importable by the browser as `./story-revote.js`" | The React client (bundled by Vite) and `server.js` import this same file. |
| `server.js:8-9` | "served from public/" | Shared with the React client, which bundles it; the server serves only `dist/`. |
| `server.js:158-160` | "rendered client-side via textContent" | The React client renders these values as text, and the export report escapes them (`escapeHtml`). |
| `server.js:370-372` | `mySocketId` "retained ... until the client migrates" | The client reads `myId` and falls back to `mySocketId`. |
| `server.js:717-721` | "matching every sibling story-queue handler" | Like `storyQueue:remove`, `setActive` and `finalize`; add and edit are rate limited. |
| `server.js:755` | "coffee cup (as 0)" | Numeric deck values plus ☕ and ?, stored as sent. |
| `server.js:818-824` | "deletes an online user ~45s later" | After the 1-hour grace period (`DISCONNECT_GRACE_MS`). |

**Tests:**

| Location | Today | Change |
| --- | --- | --- |
| `client/src/test/harness.tsx:3-10`, `:41-42`, `:105`, `:155` | the old pattern; the old `createFakeSocket` API; "the app.js load sequence"; "the old tests removed ..." | Describe what the harness does now; "the page-load sequence"; drop the last parenthetical. |
| `client/src/room/RoomController.test.ts:13` | "Same API as public/tests/app.unit.test.js createFakeSocket" | "A minimal fake Socket.IO client socket, with ack capture." |
| `client/src/test/app.unit.test.tsx:18-20` | "as it did when the old suite loaded the vanilla client (app.js) once" | Drop the clause. |
| `revote-ui.pbt.test.tsx:84`, `delete-finalized-ui.pbt.test.tsx:75`, `quiet-reconnect.pbt.test.tsx:52` | "slower than the old DOM writes" | "every run renders the full React tree" |
| `public/tests/story-revote.pbt.test.js:9-11` | names the deleted `public/delete-finalized-ui.pbt.test.js` | `tests/pbt/delete-finalized-handler.pbt.test.js` imports the generators; the React UI property tests define their own. |
| `public/tests/session-identity.pbt.test.js:23-26`, `:36`, `:66`, `:99`, `:151`, `:368-369`, `:382-385` (`:36`, `:66`, `:368-369` and `:382-385` found during design) | the clientId in localStorage; "durable per-browser identity" | The clientId uses the sessionStorage stub and the defaults use the localStorage stub. At :368-369, "per-tab identity". At :382-385, `joinPayload` reads only the cached clientId. |
| `tests/pbt/delete-finalized-handler.pbt.test.js:39` | `public/story-revote.pbt.test.js` | `public/tests/story-revote.pbt.test.js` |
| `tests/integration/session-persistence.integration.test.js:175` | "30s < 45s grace" | "30 s, inside the 1-hour grace period" |

Guarded by: the comment-only check (Testing Strategy, Preservation Checking, case 1), then the gate.

#### Step 2: Docs, Obsolete Spec and Known-Issue Comments

**`docs/react-migration-plan.md`:**
- Lines 3-4: "Status: complete." Sections 1–3 and 5–8 are the plan as approved, kept as history. Sections 4, 9 and 10 are kept current with the code. Keep the 24-file, 186-test figure, labeled as the baseline when the plan was written.
- Section 4: retitle it "UI mapping (FLAPS UI → Jetstream)". In the intro and the "Manifest gaps" note, name `.kiro/jetstream-manifest.json` (5.4.1) instead of `manifests/5.4.json`. Fix these rows:
  - Shell (:41): `SideNav id="flaps-nav" useBanner={false} customProductImageExpanded={<img ... 136×136>} customProductImageCollapsed={<img ... 32×32>} height={100} expanded onExpandChange aria-label="FLAPS navigation"` with its one `NavOption`. There is no `productName` and no `beforePrimarySlot`, and `height` uses the theme's unit (vh).
  - Section headings: `Header level={2}` for sections and `Header level={3}` for subsections.
  - Queue actions: `DestructiveIconButton buttonType="tertiary"`.
  - Voting deck: inside the `max-w-sm flaps-deck-scale` wrapper (section 9).
  - Final points (:55): `ToggleButtonGroup label="Select final points" toggles=[{ id: 'final-<v>', label, selected, disabled, showIndicator: false, onChange }]` in the same wrapper. Choosing a value finalizes at once, and un-pressing does nothing. It replaced `SegmentedControl`, which keeps every segment on one row.
  - Users (:56): `DataTable aria-label="Connected users" consolidated tall`, rows keyed by user id, element ids `user-<role>-<index>`.
  - Reconnect failure: add "never shown in production; see K1".
  - Check every other row against its component file.
- Section 9:
  - Replace the intro claim "No inline styles, no hex/rgb/px values" with what is true. Jetstream components get no inline styles. The only inline styles are the `--flaps-zoom` property that `useFitZoom` sets on the fit layer and the clipboard textarea's programmatic styles. Colors come only from `var(--colors-*)`. The only px values are the 744 px media query and the logo images' `width` and `height` attributes.
  - Delete the row for the removed SideNav user slot (:175), and drop the removed label `span` from the VotePanel row (:187).
  - Add a row for the SideNav logo `img` elements (`AppShell.tsx:40-51`, `flaps-nav-logo`, `-mt-5`; Jetstream has no image component).
  - Add a row for the `app.css:60-66` override of SideNav's product-image wrapper, which Jetstream 5.4.1 caps at `max-height: 24px` with a 14 px right margin.
  - Add a row for the deck wrappers (`VotePanel.tsx:46`, `:98`, `max-w-sm flaps-deck-scale`, `zoom: 1.3`).
  - Add the board panel classes to the grid row (`Board.tsx:8`, `p-24 border border-solid rounded-lg flaps-divider`).
  - Add a row for the `app.css:23` media query. 744 px is Jetstream's `md.min`, and a CSS media query cannot read a token.
  - In the "section + header row" row, add the queue-group classes: `flex flex-col gap-2` on the section, `flex items-center gap-2` on the heading span and `flex flex-col gap-4` on the wrapper.
- New section 10, "Known issues (recorded, not fixed)": K1–K6 from Known Issues below, each with its location and trigger.

**`README.md:39-53` layout table:**
- Add `client/src/styles/` (`app.css`, the rules no Jetstream utility covers) and `docs/design-reference/` (the TRIO screenshots and CSS-overview captures the look follows).
- `client/src/components/`: add the footer, metrics row and status chip, the `useFitZoom` and `useJiraField` hooks, and the component tests.
- `client/src/room/`: add `socket.ts`.
- `client/src/test/`: the harness (fake socket, page loads with and without React) and the UI, unit, exploration and property tests, including the controller-level bootstrap, join-guard and reconnect tests from Step 6.
- `tests/`: server unit, property-based, exploration and integration tests. Two integration tests drive the React client through the harness.
- `docs/react-migration-plan.md`: the migration record, the current component mapping, the layout exceptions and the known issues.
- Add `.kiro/` (specs, steering, hooks and the Jetstream manifest).

**Obsolete spec:** delete `.kiro/specs/codebase-housekeeping/` (`.config.kiro`, `design.md`, `requirements.md`, `tasks.md`) with file deletions. No tracked file links to it.

**Known-issue comments** (comment-only, one or two lines each, ending with "see docs/react-migration-plan.md section 10"):
- K1 at the `reconnect_failed` binding (RoomController.ts:244).
- K2 at `copyShareLink` (:921).
- K4 in the facilitator branch of `applyInitialRoleView` (:491).
- K5 in the `hasStoredJoinedSession` comment (:405).
- K6 at `prefillRememberedDefaults` (:329).
- K3 gets no code comment because the fix belongs upstream.

Guarded by: the doc checklist (Testing Strategy, Fix Checking), the comment-only check for the code files, then the gate.

#### Step 3: Dead Code, ESLint Directives and `any` Types

**File**: `client/src/room/RoomController.ts`
1. Delete `onPageHide` (:152-157), its `addEventListener` (:250) and its `removeEventListener` (:265). Next to `onPageShow`, note why leaving needs no handler: a bfcache suspension keeps the session, and the server's grace period covers a real unload.
2. Delete `isReconnecting` (:137) and its three writes (:600, :608, :616).
3. Delete the ESLint directives (:54, :65) and narrow the arguments of `RoomSocket.on`, `off` and `emit` to `unknown[]`. A design probe showed `tsc` exits 0 with this change, including `socket.ts`, the harness and the three test fakes.
4. Keep `SocketHandler` as `(...args: any[]) => void` and add a one-line reason: handlers declare their payload types, which `unknown[]` rejects under `strictFunctionTypes`. A design probe got TS2345 at :241, :245 and :246.

**File**: `client/src/components/UsersPanel.tsx:49-51`
1. Delete `ariaRowLabel`. Jetstream applies it only to the expand button (`DataTableRow.esm.js:64-73`, `:150`), and this table has no expandable rows. Keep a one-line note that `aria-label` names the row.

**File**: `client/src/test/harness.tsx`
1. Delete the ESLint directives (:16, :28). Keep the `any` types and add a one-line reason: tests read payload fields directly, and `unknown` would add 10 type errors in `app.unit.test.tsx`, `delete-finalized-ui.pbt.test.tsx` and `revote-ui.pbt.test.tsx`.
2. Delete `queueSection` (:177-180). Nothing imports it.

**File**: `server.js:144-156`
1. Replace `sanitizeString(str, maxLength, allowDashes, allowNumbers)` with `sanitizeStoryNumber(str, maxLength)`. It keeps only the branch both callers take: trim, remove characters matching `/[^A-Za-z0-9\s\-]/g`, then `slice(0, maxLength)`.
2. Update the two callers (:618, :646). The function is not exported.

Guarded by:
- `RoomController.test.ts`: "a disconnect is quiet and the reconnect shows Reconnected for 2 s", "reconnect_failed while not joined toasts once ...", and "reconnects on return to the foreground when disconnected".
- `quiet-reconnect.pbt.test.tsx` (Property 12), `app.exploration.test.tsx`, `app.unit.test.tsx` and `tests/integration/session-persistence.integration.test.js`.
- `Board.test.tsx`, and `userRows()` and `userStatuses()` as read by `revote-ui.pbt.test.tsx`, for the users table.
- `npm run typecheck`, for `queueSection` and `RoomSocket`.
- The e2e run, which adds stories with the Jira numbers `ABC-1` and `ABC-2` through the real server and resumes after a reload.
- Differentials D-1 and D-2.

#### Step 4: Redundant Logic

**File**: `client/src/room/RoomController.ts`
1. **`getStoredValue` (:422-432):** call the validator once. Return its result when it is truthy, else `null`. Keep the try/catch and its warning.
2. **Validators:** `getStoredEmoji` (:367) and `getStoredRoomId` (:435) use the default validator. `getStoredUserName` (:439) becomes `val.trim() || null`. The removed `typeof` checks cannot fail, because `getItem` returns a string here.
3. **`getClientId` wrapper (:370-372):** delete it. Import `getClientId` without the alias and call it in `start()` (:225).
4. **`setRoomCreatedButton` (:467-470):** use one assignment that sets `enabled: false` and `label: 'Room Created'`.
5. **Socket guards:** drop `this.socket &&` (:568) and `!this.socket ||` (:835, :912). `socket` is a required, readonly constructor argument. Keep `typeof this.socket.connect === 'function'`, because `connect` is optional in `RoomSocket` and the `Board.test.tsx` fake has none.
6. **Create timeout (:768):** use `RECONNECTION_TIMEOUT_MS` instead of `5000`. Keep the constant's name; its comment already says it covers create and join, and `app.exploration.test.tsx:9` refers to it.
7. Delete the extra blank line (:960).

**File**: `client/src/components/StatusChip.tsx:10`
1. Use `PILL_COLOR[pill.kind]` without `?? 'blue'`. `PILL_COLOR` is a `Record<PillKind, ChipColor>`, and every `setPill` call passes a `PillKind`.

Guarded by:
- `RoomController.test.ts`: "resumes a stored participant session and rejoins on connect" (stored name and emoji), "facilitator deep link ... auto-joins on connect" (stored name), "emits room:create, then room:created ..." (`Room Created`, disabled), "ends the loading state after 5 s without a response", "submitEntry joins ... restores the entry after the timeout", "keeps the selection and toasts when disconnected ...", "requestRevote guards ..." and "reconnects on return to the foreground ...".
- The re-vote, delete and finalize UI property and unit tests, `Board.test.tsx` for the pills, the e2e run and differential D-1.

#### Step 5: Users-Table Keys

Write the Board key test first and confirm it fails on the unfixed code (Exploratory Bug Condition Checking, case 1).

**File**: `client/src/room/types.ts`
1. Add `KeyedUser`: a `User` plus `id`, the user's key in `RoomState.users`. The key is the clientId, or the socket id when a client sent none.

**File**: `client/src/room/derive.ts:99`
1. `splitUsers` iterates `Object.entries` and returns `KeyedUser` lists. It uses the same comparator and the same stable sort over the same order, because `Object.entries` and `Object.values` share key order, so the row order does not change.

**File**: `client/src/components/UsersPanel.tsx:28-31`, `:46-48`
1. Use `key={user.id}`.
2. Keep the element id positional: `user-facilitator-<i>` and `user-voter-<i>`. This also keeps clientIds out of the DOM. Content and `aria-label` stay the same.

**File**: `client/src/room/derive.test.ts:122-131`
1. Also assert the ids: `['z']` and `['y', 'x']`.

**File**: `client/src/components/Board.test.tsx`
1. Add the key unit test (Unit Tests).

Guarded by: the new Board test, `derive.test.ts`, the existing `Board.test.tsx` cases, `userStatuses()` in `revote-ui.pbt.test.tsx`, the e2e `userRow()` lookups and differential D-3.

#### Step 6: Re-point the Three Property Tests

**Accessor.** Add this to `RoomController.ts`, in the store API section next to `getSnapshot` (:209):

```ts
/** Current session-machine state. Read-only; the property tests read it, the UI does not. */
getSessionState(): string {
  return this.machine.getState();
}
```

**Harness additions in `client/src/test/harness.tsx`:**
- `newTab()`: clears both stores, then sets `flaps_client_id` to `getClientId()` from `public/session-identity.js`. FLAPS writes the id on a tab's first load, but the module caches it for the whole test file, so a cleared store would otherwise stay without it.
- `startController(options: BootOptions)`: the same URL and storage seeding as `bootApp`, through a private `seedPage` that both share so the two loads cannot drift. It then creates `new RoomController({ socket })` and calls `start()`, with no render. It returns `{ socket, controller, dispose }`, and `disposeAll()` disposes these too.
- `connectSocket(socket)` and `dropSocket(socket)`: set `socket.connected`, then fire `connect`, or `disconnect` with `'transport close'`.
- `reachSessionState(target, options)`: drives a controller into `target` along one path from the table below, on the current tab's storage, using only public controller methods and socket events. It connects right after each load, as the real socket does. It throws if `getSessionState()` is not `target` at the end, so no case is vacuous. Options: `variant`, `room`, `modKey`, `name` and `emoji`.

| Target | Variant | Path |
| --- | --- | --- |
| INITIAL | home, participantLink, facilitatorLink | load `/`, `/room/R` or `/room/R?mod=K` |
| CREATING | home | load `/`, `setName`, `createRoom()` |
| JOINING | participantLink | load `/room/R`, `setName`, `setEmoji`, `join()` |
| JOINED | participant | the JOINING path, then `room:state` for R as a participant |
| JOINED | facilitator | the CREATING path with `setEmoji`, then `room:created { roomId: R, modKey: K }` and `room:state` as moderator |
| DISCONNECTED | participant, facilitator | the JOINED path, then `dropSocket` |
| RESUMING | storedParticipant, storedFacilitator | the JOINED path, `dispose()`, then a load of `/room/R` or `/room/R?mod=K` on the kept storage |
| RESUMING | reconnect | the DISCONNECTED path, then `connectSocket` |

Design probes confirmed every path.

**Rules shared by the three tests:**
- Start each file with `// @vitest-environment jsdom`, and use the environment's `sessionStorage` and `localStorage` with no stubs.
- Every case starts with `newTab()`, and every later load in the case keeps storage. "The stored clientId" in the assertions means the value `newTab()` writes.
- Each case disposes its controller. Cases are synchronous (no React, no user-event), so no timer fires inside a case and no fake timers are needed.
- Room ids are 5 characters and moderator keys 18 characters from the server's alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (`server.js:122`), for example `fc.string({ unit: fc.constantFrom(...ALPHABET), minLength: 5, maxLength: 5 })` in fast-check 4.6. Names have 1–20 characters, at least one of them non-whitespace. Emojis come from `EMOJIS`, the only values the Dropdown offers.
- Keep each header's property text, the `Spec: create-join-flow-overhaul (Task 5.x)` line, the `Feature: create-join-flow-overhaul, Property N` tags in the `describe` names, the per-test `Validates: Requirements` comments and `NUM_RUNS = 100`. Each header describes the current approach and lists the inputs it leaves out, with the known issue behind each.
- Silence `console.warn` around tests that fire `disconnect` (`handleDisconnect` logs it), and restore it afterwards.

**File**: `client/src/test/bootstrap.pbt.test.ts` (Property 10, Requirements 7.1, 7.4)
- Inputs:
  - a history in the tab: none, joined room X, or created room X with key K, where X is R or another room O
  - remembered defaults that another tab wrote afterwards: none, or a name and emoji in localStorage
  - a load of `/`, `/room/R` or `/room/R?mod=K` on the kept storage
- A case resumes when its history is in room R and it loads a room link.
- Tests:
  1. Resume: `getSessionState()` is RESUMING after `start()`. After `connectSocket`, exactly one `room:join` went out, with `clientId` equal to the stored clientId and `roomId` equal to R.
  2. Fresh: `getSessionState()` is INITIAL after `start()`. For `/` and `/room/R`, no `room:join` goes out after `connectSocket`. For `/room/R?mod=K`, the test makes no assertion about emits (2.8).
  3. Two reloads of a resumed tab carry the same stored clientId.
  4. Examples: a participant reload sends `{ roomId: R, name: 'Ada', emoji: '🦊', modKey: null, clientId }`; a facilitator reload sends the same with `modKey: K`; a fresh participant link enters INITIAL and sends no `room:join`; a fresh facilitator link enters INITIAL.
- Left out: histories in two rooms and localStorage joined flags (K5), and blank stored names, which FLAPS never writes. A tab that only opened a fresh facilitator link stores nothing (K4), which is the same as no history.

**File**: `client/src/test/join-guard.pbt.test.ts` (Property 6, Requirement 4.3)
- Inputs:
  - a target state and variant from the path table, covering all six states
  - a blank name: `''`, or 1–20 characters taken from space, tab, newline, carriage return, form feed and vertical tab
  - an attempt: `join()`, or `submitEntry()`, which Enter in the name field calls
- Tests:
  1. Blank names: reach the target, call `setName(blank)`, then record the session state, the snapshot without `toasts`, and the `room:join` count. After the attempt, all three are unchanged. A design probe found this holds for both attempts in all six states.
  2. Joinable names: from INITIAL on a participant or facilitator link, `join()` moves to JOINING and sends exactly one more `room:join`, named with the trimmed name.
  3. Examples: `''`, `'   '` and `'\t\n'` change nothing; `'Ada'` and `'  Ada  '` join as `'Ada'`.
- Dropped: the non-string case. `setName(value: string)` cannot receive a non-string, and Property 5 in `public/tests/session-identity.pbt.test.js:326` still checks `isJoinable` on non-strings.

**File**: `client/src/test/reconnect-payload.pbt.test.ts` (Property 11, Requirement 8.2)
- Inputs: a role (participant or facilitator), a reload or none, a name, an emoji, R, K, and 1–3 drop-and-reconnect cycles.
- Tests:
  1. From DISCONNECTED:
     - Reach JOINED for the role.
     - With a reload, dispose, load the room URL the flow left (`/room/R`, or `/room/R?mod=K` after a create) on the kept storage, then `connectSocket` and send `room:state`.
     - In each cycle, `dropSocket` (DISCONNECTED), clear the sent list, then `connectSocket`. The state must be RESUMING, exactly one `room:join` must have gone out, and its payload must equal `{ roomId: R, name: <trimmed name>, emoji, modKey: K or null, clientId: <stored> }`. Then `room:state` returns the session to JOINED.
  2. Other states (2.8): reach INITIAL (all three variants), CREATING, JOINING, JOINED or RESUMING, then `connectSocket`. The session state must be unchanged. The test makes no assertion about emits.
  3. Example: a participant `'Ada'` with `'🦊'` drops and reconnects with `{ roomId: R, name: 'Ada', emoji: '🦊', modKey: null, clientId }`.
- Left out: remembered defaults from another tab, because K6 changes the name or emoji sent, and fresh facilitator links, which never reach DISCONNECTED (K4).

**Deletions:** `public/tests/bootstrap.pbt.test.js`, `join-guard.pbt.test.js` and `reconnect-payload.pbt.test.js`. Run the mirror-insensitivity check (Exploratory Bug Condition Checking, case 2) before deleting them.

**Expected inventory:** Step 5 adds one test. Step 6 removes 11 tests and adds 10: bootstrap goes from 4 to 4, join-guard from 4 to 3, and reconnect-payload from 3 to 3. From the reviewed baseline, that gives 30 files and 252 tests again.

Guarded by: the three new files (each property passes 100 runs), the mutation checks (Fix Checking), the inventory count, the harness importers (`tests/integration/create-join-flow.integration.test.js` and `session-persistence.integration.test.js`) and the gate.

#### Step 7: Final Gate and Handoff

Run the gate and the static greps (Fix Checking). Report the gate results, the test counts, the mutation results and the changed files, and present `git status` and `git diff` for review. Leave everything uncommitted.

### Known Issues

These go into section 10 of `docs/react-migration-plan.md` in Step 2. None is fixed, and each trigger behaves as it does today (3.15).

| Id | Issue | Where and why |
| --- | --- | --- |
| K1 | The reconnect-failure path never runs in production. | `start()` binds `reconnect_failed` on the Socket (RoomController.ts:244), but socket.io-client 4.8.4 emits it only on the Manager (`node_modules/socket.io-client/build/esm/manager.js:324`), and `reconnectionAttempts` defaults to Infinity (`manager.js:22`). The "Unable to rejoin. Please join manually." toast, the session reset and the `reconnect-failed` notification never appear. Tests reach them by firing the event on the fake socket. |
| K2 | The share action reports success when the copy failed. | `copyShareLink` (:921) shows "✓ Link copied to clipboard!" after `copyToClipboard` has swallowed both a Clipboard API failure and an `execCommand('copy')` failure. |
| K3 | React logs a DOM-nesting warning for the users table. | Jetstream 5.4.1 `DataTable` renders its `tr` rows directly under `table`, with no `tbody`. Rendering works; development builds and tests log the warning. The fix belongs upstream. |
| K4 | A facilitator link opened in a tab without a stored session leaves the session machine in INITIAL. | `handleConnect` auto-joins, but `room:state` has no transition from INITIAL, and `applyInitialRoleView` (:491) presets `userJoined`, so `saveJoinedState` never runs. A disconnect then shows the pre-join Name and Join controls until the next `room:state`, and every reload of the tab starts fresh. Found during design. |
| K5 | A joined flag without a matching session record blocks joining. | `start()` resumes on a `flaps_joined_<ROOM>` flag in either store, but `handleParticipantReconnection` (:529) also needs `flaps_room_id` to equal the room and a stored name. Without them it shows the pre-join controls with Join disabled while the machine stays in RESUMING, where `syncEntryEnabledFromName` (:717) never re-enables Join, so the participant cannot join that room from the tab. FLAPS leaves such a flag when a tab joins room A, then room B, then opens room A's link again, because `join()` clears only the current room's flag. A localStorage flag from an older build has the same effect. Found during design. |
| K6 | Another tab's remembered defaults leak into a resumed session. | localStorage `flaps_name` and `flaps_emoji` are shared by all tabs and pre-fill a resumed session (:329). After a reload, a participant's first `room:state` saves the remembered name as the tab's `flaps_user_name`, so later reconnects send it, and a facilitator's rejoin sends the remembered emoji. If another tab joined in between, this tab's user is renamed or changes emoji. Found during design. |

### Decisions

- **D1, 2.8.**
  - In the reconnect test, keep "a connect from any state other than DISCONNECTED leaves the session state unchanged" and drop "emits nothing". The shipped `handleConnect` re-emits `room:join` on every connect of a facilitator link, and on every connect of a participant tab whose stored session matches the room; the first connect after a resumed load is one such case. Property 11 covers only DISCONNECTED.
  - In the bootstrap test, keep "emits nothing" for fresh participant links and the home page, where the controller sends nothing, and assert only INITIAL for fresh facilitator links, which auto-join on connect as `RoomController.test.ts` expects.
  - `RoomController` is unchanged. The user made both decisions, and bugfix.md 1.8 and 2.8 now state them.
- **D2, `getSessionState()`.** 2.7 allows the accessor only if a property cannot be observed through the snapshot and emitted events. Three claims cannot be:
  - Property 11's RESUMING. JOINED, DISCONNECTED and RESUMING all derive the same in-session controls. Without the `RECONNECT_ATTEMPT` dispatch, the next `room:state` still moves DISCONNECTED to JOINED (the fast-reconnect transition), so no snapshot or emit differs.
  - The kept 2.8 claim. A connect in JOINING re-renders the pre-join controls while the machine stays in JOINING (design probe), so the snapshot cannot stand in for the session state.
  - Property 10 on facilitator links. `applyInitialRoleView` renders the in-session controls for a stored session whatever the machine state, and `syncEntryEnabledFromName` skips `?mod=` links.
  
  The accessor only reads `machine.getState()`, and production code never calls it.
- **D3, no React in the re-pointed tests.** The three properties concern the controller's session state and emits, not the DOM, and 2.7 allows "a fake socket and window". A controller-only load took about 0.04 ms in the design probe (100 loads in 4 ms), while the property tests that render React set a 120 s budget per property. Property 12 keeps using the full harness.
- **D4, inputs left out.** The gate needs a green suite and the known issues stay unfixed, so each generator leaves out the FLAPS-written states where the shipped controller breaks the property because of K4, K5 or K6, and names them in its header. Encoding a bug as expected behavior was rejected.
- **D5, `any`.** The `RoomSocket` members narrow to `unknown[]`. `SocketHandler` and the harness keep `any`, for the reasons in Step 3.
- **D6, `sanitizeStoryNumber`.** The new name says what the one remaining branch does. Both callers behave exactly as before.
- **D7, `KeyedUser`.** Carrying the id through `splitUsers` keeps the derivation in one place and its order unchanged. An identity map in `UsersPanel` was rejected as harder to follow.
- **D8, e2e state file.** `ROOMS_STATE_FILE` points at a temporary path so the gate never overwrites the user's `.rooms-state.json`.

### Left As Is

These were checked during the review and the design, and they are correct today:
- Jetstream usage: no deprecated props, imports only from `@jetstream/*`, and no raw form controls, `style={{}}` or hex and rgb colors.
- The `shrink-0` wrappers around `Button`, because `Button.styled.esm.js:130` always sets `width: 100%`. Card has no prop that turns off its own selection, and Jetstream has no image component.
- The `useSyncExternalStore` setup, StrictMode safety and `RoomBar`'s `autoFocus`.
- `consolidated` and `tall` on the users table (both change its look) and the SideNav `height` (in vh).
- `useFitZoom.ts` and its test, which are new user files with no inventory entries.

## Testing Strategy

### Validation Approach

Most of C is text: comments, doc rows and a spec folder. Scripted greps and a review checklist check those, not new tests, because 3.11 allows test-inventory changes only for the re-pointed tests and for tests whose covered code changed. The testable parts of C, the positional key and the mirror tests, first get exploratory checks against the unfixed code, then fix checks. Preservation is checked after every step by the gate, plus targeted checks: a comment-only check for Steps 1 and 2, and scratch differential properties for Steps 3–5.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate the bug BEFORE implementing the fix. Confirm or refute the root cause analysis. If we refute, we will need to re-hypothesize.

**Test Plan**: Run the new Board key test against the unfixed `UsersPanel`, and run the mirror tests against mutated controllers in a scratch copy of the base commit.

**Test Cases**:
1. **Row node identity** (`Board.test.tsx`, written before the Step 5 fix): broadcast Mo (facilitator), Bob and Cy, keep Bob's `tr`, then broadcast again with Al added. Bob's row must be the same node (will fail on unfixed code: the `voter-0` key hands Bob's node to Al).
2. **Mirror insensitivity** (scratch copy): apply each mutation M1–M6 from Fix Checking to `RoomController.ts` and run the three mirror tests. They are expected to pass every time, because they import only `session-machine.js` and `session-identity.js`. This is the counterexample for 1.7.
3. **Design-time probes** (already run in a scratch copy): fresh facilitator links emit `room:join` on connect (D1); RESUMING cannot be told apart from JOINED in the snapshot, and a connect in JOINING re-renders the pre-join controls (D2); K4, K5 and K6 reproduce.

**Expected Counterexamples**:
- Bob's `tr` shows Al after the second broadcast.
- The mirror tests stay green with `RECONNECT_ATTEMPT` removed, with the join guard removed and with the bootstrap forced to fresh.
- Possible causes: rows keyed by index, and tests that never import the controller they claim to check.

### Fix Checking

**Goal**: Verify that for all artifacts where the bug condition holds, the cleaned tree satisfies expectedBehavior.

**Pseudocode:**
```
FOR ALL X WHERE isBugCondition(X) DO
  X' := cleanup(X)
  ASSERT expectedBehavior(X, X')
END FOR
```

**Checks**:
- **Static greps**:
  `git grep -nE "app\.js|public/index\.html|old index\.html|styles\.css|app\.unit\.test\.js|public/delete-finalized-ui|(decision|plan) A[0-9]+|eslint-(disable|enable)|45s|styled green|same options as|DOM writes|served from public|via textContent|until the client migrates|every sibling|\(as 0\)|125px|set on \.flaps-main|flaps-main's own zoom|spacing token|legacy sessionStorage|per-browser identity|btn\.disabled = false when|A select only" -- client public server.js tests e2e`
  On today's tree it prints only the lines Step 1 and Step 3 list, plus the three mirror tests. After Step 3 it prints only the mirror tests, and in Step 7, after Step 6 has deleted them, it must print nothing.
- **Doc checklist** (Step 2):
  - Each section 4 row matches its component file.
  - Each plain element found by `grep -nE "<(div|span|img|ul|li|dl|footer|main|section)[ >]" client/src/components/*.tsx` has a section 9 row.
  - Each section 9 claim about `app.css` matches the file.
  - Each README row matches `ls`.
  - `ls .kiro/specs` shows four folders.
- **Mutation checks** (scratch copy of the final tree, one mutation at a time; each must fail at least one re-pointed property):
  - M1: `start()` always dispatches `BOOTSTRAP_FRESH`. Bootstrap test 1 fails.
  - M2: `handleParticipantReconnection` sends `room:join` before its stored-session check. Bootstrap test 2 fails.
  - M3: `join()` skips its `isJoinable` guard. Join-guard test 1 fails.
  - M4: `handleConnect` skips the `RECONNECT_ATTEMPT` dispatch. Reconnect test 1 fails.
  - M5: `handleParticipantReconnection` leaves `emoji` out of the payload. Reconnect test 1 fails.
  - M6: `handleConnect` also dispatches `ROOM_STATE`. Reconnect test 2 fails, because JOINING and RESUMING move to JOINED.
- **Keys:** the Board key test passes, and the derive test asserts the ids.

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed function produces the same result as the original function.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT original(input) = fixed(input)
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:
- It generates many test cases automatically across the input domain
- It catches edge cases that manual unit tests might miss
- It provides strong guarantees that behavior is unchanged for all non-buggy inputs

**Test Plan**: The existing suite and the e2e run already pin the current behavior; run them after every step. For the steps that change code, compare the base and edited code directly in a scratch copy, so any difference shows up as a counterexample rather than as a passing test that happens not to look.

**Test Cases**:
1. **Comment-only check (Steps 1 and 2)**: after `npm run build`, the `dist/` hash list must equal the Step 0 list. That list covers all client code and the `public/` modules the client bundles. For every other changed code file (`server.js` and the tests), the comment-stripped output must equal the base commit's, for example `ts.transpileModule(source, { compilerOptions: { removeComments: true, target: ESNext, module: ESNext, jsx: Preserve } })` using the repo's TypeScript, run from a script outside the repo. A design probe showed that comment edits keep both outputs identical and a one-token code edit changes the stripped output.
2. **D-1, controller differential (after Steps 3 and 4, scratch copy)**: place the base commit's `RoomController.ts` next to the edited one. Generate at least 200 runs. Each run is a storage state, a URL and a sequence of steps; a step is a public action, a socket event (`connect`, `disconnect`, `connect_error`, `error`, `reconnect_failed`, `room:created`, `room:state`), a page event (`visibilitychange`, `pageshow`, `pagehide`) or a fake-timer advance. Run both controllers from the same start. They must publish equal snapshot sequences, emit equal messages (ack presence included), leave equal storage and URLs, and make equal `console.warn` and `console.error` calls. `copyShareLink` and `exportPdf` are left out because Steps 3 and 4 do not touch them.
3. **D-2, sanitizer differential (Step 3, scratch copy)**: for arbitrary strings (unicode, whitespace, punctuation) plus `null`, `undefined` and numbers, `sanitizeStoryNumber(x, 12)` equals the base `sanitizeString(x, 12, true, true)`.
4. **D-3, users-table render differential (Step 5, scratch copy)**: for generated users records and broadcast sequences, the base and edited `UsersPanel`, rendered inside the Jetstream providers on a controller, give the same `table` HTML after every broadcast.
5. **Suite and inventory**: after every step the whole suite passes, and the counts equal the baseline except for Step 5 (one more test) and Step 6 (11 tests removed, 10 added, 30 files before and after).

### Unit Tests

- New `Board.test.tsx` case: a user's row node survives a broadcast that inserts another user before it, the element ids read `user-facilitator-0` and `user-voter-0` to `user-voter-2`, and the `aria-label` values stay in name order.
- Changed `derive.test.ts` case: `splitUsers` returns the names and the ids.
- The example tests in the three re-pointed files.
- The existing guards named in each step, chiefly `RoomController.test.ts`.

### Property-Based Tests

- The re-pointed files: Property 10 (resume, fresh, stable clientId), Property 6 (blank names, joinable names) and Property 11 (from DISCONNECTED, from other states), at 100 runs each.
- The existing properties that guard preservation: Property 12 (`quiet-reconnect.pbt.test.tsx`), the re-vote and delete UI properties, the server properties in `tests/pbt/`, and the shared-module properties in `public/tests/`.
- The scratch differentials D-1 to D-3, which are not committed.

### Integration Tests

- `tests/integration/create-join-flow.integration.test.js` and `session-persistence.integration.test.js` import the harness, so they guard the harness edits in Steps 3 and 6.
- `tests/integration/revote-integration.test.js` and `delete-finalized-integration.test.js` guard the server edits.
- `npm run e2e` after every step runs the full two-session round on port 3100: create, add stories with Jira numbers, share, join, vote, reveal, finalize, re-vote, delete, export and resume after a reload.
