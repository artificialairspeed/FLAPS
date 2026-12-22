# Implementation Plan: Post-Migration Cleanup

## Overview

This plan carries out the behavior-preserving cleanup in `design.md` for the defects in `bugfix.md` 1.1–1.12. Task 1 starts the work only from a committed tree and records the baseline. Tasks 2 and 3 run the exploration checks and the preservation checks on the unfixed tree. Task 4 applies design Steps 1–6 in order, with a gate after each step. Task 5 runs the final gate, and task 6 stops for review with every change uncommitted. `RoomController.ts` and `server.js` stay single modules. The UI, the Socket.IO protocol, storage and the file layout stay as they are, apart from the three moved tests and the deleted spec, and no dependency is upgraded. Known issues K1–K6 are recorded and not fixed.

Conventions used by every task:

- **Paths.** `REPO=/Users/e113775/Applications/flaps`. `SCRATCH=/tmp/flaps-post-migration-cleanup` holds every scratch file, scratch copy, report and test output; no scratch artifact goes inside `REPO`. `BASE` is the commit recorded in task 1 (`$SCRATCH/base-commit.txt`). Every "before" text comes from `git show "$BASE":<path>`.
- **Scratch copies.** A base copy is `git archive "$BASE" | tar -x -C <dir>`. A working-tree copy is an `rsync -a` of `REPO` without `.git`, `node_modules`, `dist`, `test-results`, `.agents` and `.rooms-state.json`. Both get a `node_modules` symlink to `$REPO/node_modules`. Use a fresh copy for each check run.
- **Locate by content.** The design's line numbers come from the reviewed tree and drift as the steps edit files. Find each target by its text (for example `git grep -nF '<text>'`), confirm it is the spot the design means, and stop and report when the text is missing or matches more than once.
- **Step gate**, run after every step in this order (design Working Rule 3):
  1. `npm run typecheck` exits 0.
  2. `npm test -- --reporter=default --reporter=json --outputFile.json=$SCRATCH/results-<step>.json` passes. Then `node $SCRATCH/bin/inventory.mjs $SCRATCH/results-<step>.json > $SCRATCH/inventory-<step>.txt`, and `diff` it against the previous step's inventory. The only differences allowed are the ones the Notes table lists for this step.
  3. `npm run build` succeeds.
  4. `ROOMS_STATE_FILE="$(mktemp -d "$SCRATCH/e2e-state.XXXXXX")/rooms-state.json" FLAPS_E2E_SCREENSHOTS="$SCRATCH/e2e-shots" npm run e2e -- --output="$SCRATCH/e2e-output"` passes, and `shasum -a 256 -c $SCRATCH/rooms-state.sha` still passes, so the user's `.rooms-state.json` was not touched.
  5. `git status --porcelain` lists only files that this step and the earlier steps name.
- **Failures.** Stop inside the step, fix or undo only that step's edit, and rerun the gate. Never touch a file the step does not list (design Working Rule 4).
- **Git.** Run only read-only git commands (`status`, `diff`, `show`, `grep`, `archive`, `rev-parse`, `ls-files`). Never run `add`, `mv`, `rm`, `commit`, `stash`, `reset`, `checkout`, `restore`, `clean` or `worktree`. Delete files with file deletions. Never commit, stash, discard or stage the user's changes.
- **Vitest output paths.** Write `--outputFile.json=<path>` and `--json=<path>` with `=` and a path inside `$SCRATCH`. `--json` takes an optional value, so `vitest list --json <test file>` writes the JSON over that test file.
- **Throwaway checks** (the comment-only checker, D-1, D-2, D-3, the mutation script, the Board case draft and the scratch copies) live only in `$SCRATCH`. They are never copied into `REPO` or committed, and each is deleted after its last use, which the tasks name.
- **Jetstream.** The cleanup adds no Jetstream usage. Follow `.kiro/steering/jetstream-conventions.md`. Take every component name, import and prop written in code or docs from the component file that uses it and from `.kiro/jetstream-manifest.json` (5.4.1); the installed `node_modules/@jetstream/*` type declarations win on any conflict. Never write a name, import or prop that neither the code nor the installed types contain.
- **Untouched.** Do not edit `.agents/`, `.dockerignore` or `.kiro/` outside this spec's folder, apart from the `codebase-housekeeping` deletion in Step 2. The three completed specs (`clear-revote-finalized-story`, `create-join-flow-overhaul`, `session-persistence-on-tab-inactive`) were deleted in commit 4b92b00; read them with `git show 6c99de8:<path>` when a step needs their wording, and do not restore them.

## Tasks

- [ ] 1. Check the clean-tree precondition and record the baseline (design Step 0)
  - Before anything else, run `git status --porcelain -- . ':(exclude).kiro/specs/post-migration-cleanup'` in `REPO`. The tree is clean only if this prints nothing.
  - If it prints anything, stop. Show the paths and ask the user to commit them. Do not commit, stash, discard or stage anything, and start no other task. When the user says the commit is done, run the check again. When this plan was written, the check listed 27 paths (23 modified, 4 untracked).
  - Create `$SCRATCH` and confirm it resolves outside `REPO`. Save the output of `git rev-parse HEAD` to `$SCRATCH/base-commit.txt`; this is `BASE`.
  - Write the gate helpers in `$SCRATCH/bin/`:
    - `inventory.mjs <report.json>` prints `<path relative to REPO> :: <fullName>` for every test, sorted. It prints `files=<testResults.length> tests=<numTotalTests> passed=<numPassedTests> failed=<numFailedTests>` to stderr, and exits 1 unless `success` is true and every test status is `passed`.
    - `dist-hash.sh` runs `cd "$REPO/dist" && find . -type f -exec shasum -a 256 {} + | LC_ALL=C sort -k2`.
    - `static-grep.sh` holds the design's Fix Checking `git grep -nE "..." -- client public server.js tests e2e` command, copied exactly, so every later run uses the same pattern.
  - Record the files that must not change. Run `shasum -a 256 .rooms-state.json > $SCRATCH/rooms-state.sha`, and do not print or copy that file, because it holds moderator keys. Run `find .agents -type f -exec shasum -a 256 {} + 2>/dev/null | LC_ALL=C sort -k2 > $SCRATCH/agents.sha`. Since 4b92b00, `.agents/` holds no files, so an empty list is the expected baseline.
  - Run the step gate as `step0`, and keep these baseline records:
    - `npm run typecheck` exits 0.
    - `npm test` passes. The design expects 30 files / 252 tests. If the committed tree gives other numbers, use them as the baseline and say so in the task 6 report. Keep `$SCRATCH/inventory-step0.txt`.
    - After `npm run build`, save the `dist-hash.sh` output to `$SCRATCH/dist-step0.txt`.
    - The e2e run passes, `.rooms-state.json` is unchanged, and the temporary state file exists afterwards, which shows that the server wrote there.
    - The e2e web server rebuilt `dist/`. Run `dist-hash.sh` again; the output must equal `dist-step0.txt`. If two builds of the same tree differ, stop and report, because the byte-identical check in Steps 1 and 2 cannot work.
  - _Requirements: 3.11, 3.12, 3.14_

- [ ] 2. Write and run the bug condition exploration checks on the unfixed tree
  - **Property 1: Bug Condition** - Leftovers removed and properties checked against RoomController
  - **CRITICAL**: These checks MUST FAIL on the unfixed tree. The failure confirms the bug exists.
  - **DO NOT attempt to fix the checks or the code when they fail**
  - **NOTE**: The checks encode the design's `expectedBehavior`. Task 4.7 re-runs them to validate the fix.
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: The defects are deterministic artifacts, so each property is scoped to concrete failing cases: the static grep hits, the Al-before-Bob broadcast, and the mutations M1–M6
  - Bug condition (design `isBugCondition`): an artifact at `BASE` that is a comment naming a deleted file, citing A4/A8/A9, contradicting the code or holding an ESLint directive; code with no observable effect or with redundant logic; a users-table row keyed by position; a property test that claims a `RoomController` property without importing it; a doc row that contradicts the code; the obsolete spec; or a real bug recorded nowhere.
  - Expected behavior (design `expectedBehavior`): comments describe only existing code and match it; dead code is gone and each value is computed once; rows are keyed by user id with ids, order, content and names unchanged; the property tests drive `RoomController` and fail when the behavior they guard breaks; the docs match the code; the obsolete spec is gone; every real bug is listed.
  - Create the base copy `$SCRATCH/base` (see Scratch copies). Run every check on `BASE`, either read-only in `REPO` or in that copy.
  - Static grep: `static-grep.sh > $SCRATCH/grep-step0.txt` finds hits. When this plan was written it printed 72 lines in 31 files; commit 4b92b00 reworded the line-2 header comments in `RoomController.ts` and `derive.ts`, so record the actual count as the baseline. The hits include the 4 ESLint directive lines and 6 lines in the three mirror tests.
  - Code probes: `git grep -n` finds `onPageHide`, `isReconnecting`, `ariaRowLabel`, `queueSection`, `sanitizeString(`, `getStableClientId`, `?? 'blue'` and the `5000` create timeout in `createRoom()`.
  - Doc probes: `docs/react-migration-plan.md` has the interim status line from 4b92b00 ("Status: COMPLETED (shipped in 10854e5; kept for historical reference)."), which does not say which sections are kept current; it maps the final points to `SegmentedControl` and has no known-issues section. The README layout table has no `client/src/styles/` or `docs/design-reference/` row. `ls .kiro/specs` lists `codebase-housekeeping`.
  - Row node identity (design Exploratory case 1): add a case to `$SCRATCH/base/client/src/components/Board.test.tsx`.
    - It broadcasts users keyed `mo` (Mo, facilitator), `bob` (Bob) and `cy` (Cy), keeps the `tr[aria-label^="Bob,"]` node, then broadcasts again with `al` (Al) added.
    - It asserts that the Bob row is the same node, that the row ids read `user-facilitator-0`, `user-voter-0`, `user-voter-1` and `user-voter-2`, and that the `aria-label` values follow name order (Mo, then Al, Bob, Cy).
    - Run `npx vitest --run client/src/components/Board.test.tsx` in `$SCRATCH/base`. Expected: the new case fails, because Bob's old node now shows Al.
    - Save the case to `$SCRATCH/checks/board-key-case.tsx`. Task 4.5 adds it to the repo unchanged.
  - Mirror insensitivity (design Exploratory case 2): write `$SCRATCH/checks/mutate.mjs <file> <M1..M6>`. It applies one mutation to `RoomController.ts` by content and exits 1 unless its anchor matches exactly once:
    - M1: `start()` always dispatches `EVENTS.BOOTSTRAP_FRESH` (replace the `hasStoredJoinedSession(...)` choice between `BOOTSTRAP_RESUME` and `BOOTSTRAP_FRESH`).
    - M2: `handleParticipantReconnection` sends its `room:join` before the stored-session check (move the emit above `if (!storedUserName || !wasJoined)`).
    - M3: `join()` skips its `isJoinable` guard (only the guard inside `join()`, not the one in `createRoom()`).
    - M4: `handleConnect` skips the `RECONNECT_ATTEMPT` dispatch.
    - M5: `handleParticipantReconnection` leaves `emoji` out of its payload (the `emoji: this.getStoredEmoji(),` line).
    - M6: `handleConnect` also dispatches `EVENTS.ROOM_STATE`, as its first statement.
  - For each mutation, mutate `$SCRATCH/base/client/src/room/RoomController.ts`, run `public/tests/bootstrap.pbt.test.js`, `join-guard.pbt.test.js` and `reconnect-payload.pbt.test.js` there, then restore the file from `BASE`. Expected: all 11 mirror tests pass under every mutation. This is the counterexample for 1.7.
  - For 1.8, cite the existing `RoomController.test.ts` case "facilitator deep link shows main and footer and auto-joins on connect": a fresh facilitator link emits `room:join` on connect, which the mirror bootstrap test says never happens.
  - **EXPECTED OUTCOME**: Every check FAILS its expected behavior (this is correct - it proves the bug exists): the grep and the probes find leftovers, the Board case fails, and the mirror tests stay green under all six mutations
  - Record the counterexamples in `$SCRATCH/exploration.md` (the grep count, the Board failure message and the per-mutation mirror results) for the task 6 report
  - Mark the task complete when the checks are written, run, and their failures recorded
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12_

- [ ] 3. Write and run the preservation checks on the unfixed tree
  - **Property 2: Preservation** - Runtime behavior unchanged
  - **IMPORTANT**: Follow the observation-first methodology
  - Non-bug inputs: every runtime input (user actions, socket events, page lifecycle events, storage states and timer expiries). No runtime input satisfies `isBugCondition`, so each must behave as it does on `BASE`.
  - Observe behavior on the unfixed tree: the task 1 baseline (suite, inventory, `dist/` hash list and e2e run) is the committed half of this property. Write the throwaway half in `$SCRATCH/checks/`. The comment-only checker only reads `REPO` and `git show` output. D-1, D-2 and D-3 are property-based tests that each run in a fresh working-tree copy, with the base files they compare written from `git show "$BASE":<path>`:
    - Comment-only checker `strip-compare.mjs` (design Preservation case 1): for every changed `.js`, `.ts` and `.tsx` file in `git diff --name-only "$BASE"`, compare the `ts.transpileModule` output of the base and current text, with `removeComments: true`, `target: ESNext`, `module: ESNext` and `jsx: Preserve`, using the repo's TypeScript. It prints each mismatch and exits 1 on any. Self-test: a pair that differs only in a comment compares equal, and a one-token code edit compares different.
    - D-1, the controller differential `controller.diff.test.ts` (design Preservation case 2), in jsdom with fast-check and at least 200 runs:
      - The base `RoomController.ts` sits next to the current one as `RoomController.base.ts`.
      - A run is a storage state (any `flaps_*` keys in either store, including a localStorage `flaps_joined_<ROOM>` flag), a URL (`/`, `/room/R` or `/room/R?mod=K`) and a sequence of steps. A step is a public action other than `copyShareLink` and `exportPdf`; a socket event (`connect`, `disconnect`, `connect_error`, `error`, `reconnect_failed`, `room:created` or `room:state`); a page event (`visibilitychange`, `pageshow` or `pagehide`); or a fake-timer advance.
      - Both controllers start from the same state. They must publish equal snapshot sequences, emit equal messages (ack presence included), leave equal storage and URLs, and make equal `console.warn` and `console.error` calls.
    - D-2, the sanitizer differential `sanitizer.diff.test.ts` (design Preservation case 3): extract the base `sanitizeString` and the current story-number sanitizer (`sanitizeStoryNumber` after Step 3, `sanitizeString` before it) from the two `server.js` texts and evaluate each in isolation. For arbitrary strings (unicode, whitespace and punctuation) plus `null`, `undefined` and numbers, the current function with `maxLength` 12 must equal the base `sanitizeString(x, 12, true, true)`. At least 200 runs.
    - D-3, the users-table render differential `users-table.diff.test.tsx` (design Preservation case 4): render the base `UsersPanel.tsx` (importing a base copy of `derive.ts`) and the current one, each on its own controller and fake socket inside the `App.tsx` provider stack (`BreakpointProvider`, `SWAThemeProvider theme="jetstream" forceDark`, `AppContainer`, `RoomProvider`). For generated users records and broadcast sequences, the `table[aria-label="Connected users"]` HTML must be equal after every broadcast. At least 200 runs.
  - Property-based generation covers many storage states, URLs and event orders that the committed tests do not, which gives a stronger guarantee that behavior is unchanged
  - Run every check base against base on the unfixed tree
  - Sanity check: in a throwaway copy, inject one difference per check (a one-token code edit, a changed toast string, a changed sanitizer pattern and a changed row label) and confirm that each check reports a counterexample. Then delete that copy.
  - **EXPECTED OUTCOME**: All checks PASS (this confirms the baseline behavior to preserve, and that the checks are deterministic)
  - Mark the task complete when the checks are written, run, and passing on the unfixed tree
  - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.7, 3.8, 3.11, 3.15_

- [ ] 4. Fix the post-migration leftovers (design Steps 1–6)

  - [ ] 4.1 Step 1: fix comments only
    - Work through every row of the design's Step 1 tables ("Client app code", "Shared modules and server", "Tests"). For each row, find the "Today" text by content. For a row that paraphrases, find the comment it describes near the hinted line and confirm it by content. Apply the "Change" column, and change nothing but comment text (JSX and CSS comments count).
    - Leave alone the three mirror tests (Step 6 deletes them) and the comments the design keeps: the spec-wording maps in `revote-ui.pbt.test.tsx`, `delete-finalized-ui.pbt.test.tsx`, `delete-finalized-ui.unit.test.tsx` and `app.exploration.test.tsx`, and "fall back to the legacy method" in `copyToClipboard`.
    - Before writing a fact into a comment, confirm it in the code it describes. Examples: the options in `socket.ts`, `DISCONNECT_GRACE_MS` (1 hour), `--flaps-zoom` on `.flaps-fit`, the 136 px expanded logo in `AppShell.tsx`, `buttonType="primary"` on the Join button in `RoomBar.tsx`, the `myId`/`mySocketId` fallback in `handleRoomState`, `escapeHtml` in `exportQueue.ts`, and which story-queue handlers call `checkRateLimit`.
    - `static-grep.sh` now prints only the 4 ESLint directive lines (Step 3 removes them) and the 6 mirror-test lines.
    - Design check (comment-only): `strip-compare.mjs` reports no mismatch, and after the gate's build the `dist-hash.sh` output equals `dist-step0.txt`.
    - Step gate as `step1`: the inventory equals `step0`.
    - Guarded by: the comment-only check and the whole suite
    - _Bug_Condition: isBugCondition(X) where X.kind = comment AND (namesDeletedFileAsCurrent(X) OR citesDecisionId(X) OR contradictsCode(X))_
    - _Expected_Behavior: expectedBehavior(X, X') case comment: describesOnlyExisting(X') AND matchesCode(X')_
    - _Preservation: dist/ byte-identical to step0, and the comment-stripped output of every changed code file equals BASE (design Preservation case 1)_
    - _Requirements: 2.1, 2.2, 3.1, 3.7, 3.11_

  - [x] 4.2 Step 2: update the plan and README, delete the obsolete spec, and add known-issue comments
    - `docs/react-migration-plan.md`, per design Step 2:
      - Status lines: write "Status: complete." and say that sections 1–3 and 5–8 are the plan as approved, kept as history, while sections 4, 9 and 10 are kept current with the code. Keep the 24-file, 186-test figure, labeled as the baseline when the plan was written.
      - Section 4: retitle it "UI mapping (FLAPS UI → Jetstream)", and name `.kiro/jetstream-manifest.json` (5.4.1) instead of `manifests/5.4.json`. Fix the Shell, section heading, queue action, voting deck, final points, users and reconnect-failure rows as the design lists, and check every other row against its component file.
      - Section 9: replace the "No inline styles, no hex/rgb/px values" claim with the design's wording. Delete the SideNav user slot row and the VotePanel label `span`. Add rows for the SideNav logo `img` elements, the `#flaps-nav div:has(> .flaps-nav-logo)` override in `app.css`, the `max-w-sm flaps-deck-scale` deck wrappers and the `@media screen and (min-width: 744px)` query. Add the board panel classes and the queue-group classes to their rows.
      - New section 10, "Known issues (recorded, not fixed)": K1–K6 from the design's Known Issues table, each with its file, function and trigger.
    - Before citing a Jetstream internal, confirm it in the installed files: the product-image wrapper's `max-height: 24px` and 14 px right margin in `node_modules/@jetstream/navigation/sidenav/SideNav.styled.esm.js`, and `md.min` = 744 px in `node_modules/@jetstream/themes/theme-files/common/breakpoints.esm.js`. If the installed files say otherwise, write what they say and note the difference in the report.
    - `README.md` layout table, per design Step 2. The `.kiro/` row must also name `skills/`, which is tracked; the design's wording leaves it out.
    - Obsolete spec: confirm that `git grep -n codebase-housekeeping -- . ':(exclude).kiro/specs/post-migration-cleanup' ':(exclude).kiro/specs/codebase-housekeeping'` prints nothing. Then delete `.config.kiro`, `design.md`, `requirements.md` and `tasks.md` in `.kiro/specs/codebase-housekeeping/` and remove the empty folder.
    - Known-issue comments in `client/src/room/RoomController.ts`. Each is comment-only, one or two lines long, and ends with "see docs/react-migration-plan.md section 10":
      - K1 at the `reconnect_failed` binding in `start()`
      - K2 at `copyShareLink`
      - K4 in the `hasModKey` branch of `applyInitialRoleView`
      - K5 in the `hasStoredJoinedSession` doc comment
      - K6 at `prefillRememberedDefaults`
      - K3 gets no code comment, because the fix belongs upstream
    - Design check (doc checklist): each section 4 row matches its component file; each plain element printed by `grep -nE "<(div|span|img|ul|li|dl|footer|main|section)[ >]" client/src/components/*.tsx` has a section 9 row; each section 9 claim about `app.css` matches the file; each README row matches `ls`; `ls .kiro/specs` shows only `post-migration-cleanup`.
    - Design check (comment-only, code files): `strip-compare.mjs` reports no mismatch, and after the gate's build the `dist-hash.sh` output equals `dist-step0.txt`. Then delete `strip-compare.mjs` (last use).
    - Step gate as `step2`: the inventory equals `step1`.
    - Guarded by: the doc checklist, the comment-only check and the whole suite
    - _Bug_Condition: X.kind = docRow AND contradictsCode(X); X = '.kiro/specs/codebase-housekeeping/'; X.kind = realBug AND NOT recordedInKnownIssues(X)_
    - _Expected_Behavior: matchesCode(X'); the obsolete spec is absent; listedInKnownIssues(X) AND behaviorUnchanged(X)_
    - _Preservation: no code token changes; the retained specs and .agents/ are unchanged; every known-issue trigger behaves as it does today_
    - _Requirements: 2.9, 2.10, 2.11, 2.12, 3.10, 3.15, 3.16_

  - [x] 4.3 Step 3: remove dead code, ESLint directives and the unneeded `any` types
    - `client/src/room/RoomController.ts`:
      - Delete `onPageHide` and its `addEventListener('pagehide', ...)` and `removeEventListener('pagehide', ...)` calls. Next to `onPageShow`, note why leaving needs no handler: a bfcache suspension keeps the session, and the server's grace period covers a real unload.
      - Delete the `isReconnecting` field and its writes in `handleConnect`, `handleDisconnect` and `handleReconnectFailed`.
      - Delete the `eslint-disable` and `eslint-enable` comments, and narrow the arguments of `RoomSocket.on`, `off` and `emit` to `unknown[]`. Keep `SocketHandler` as `(...args: any[]) => void`, with the one-line reason from design Step 3.
    - `client/src/components/UsersPanel.tsx`: first confirm in `node_modules/@jetstream/tables/data-table-row/DataTableRow.esm.js` that `ariaRowLabel` labels only the expand button. Then delete the `ariaRowLabel` prop and keep a one-line note that `aria-label` names the row.
    - `client/src/test/harness.tsx`: delete the ESLint comments and keep the `any` types, with the one-line reason from design Step 3. Delete `queueSection` once `git grep -n queueSection` shows only its definition.
    - `server.js`: before the edit, confirm that `git grep -n sanitizeString` shows only the definition and the two callers, and that the `export { ... }` list does not name it. Replace `sanitizeString(str, maxLength, allowDashes, allowNumbers)` with `sanitizeStoryNumber(str, maxLength)`, which trims, removes `/[^A-Za-z0-9\s\-]/g` and slices to `maxLength`. Update the callers in `handleStoryQueueAdd` and `handleStoryQueueEdit`.
    - `static-grep.sh` now prints only the 6 mirror-test lines.
    - Design check (differentials): D-1 and D-2, base against the working tree, in a fresh copy. Both pass.
    - Step gate as `step3`: the inventory equals `step2`.
    - Guarded by:
      - `RoomController.test.ts`: "a disconnect is quiet and the reconnect shows Reconnected for 2 s", "reconnect_failed while not joined toasts once, sets the banner flag, and room:state clears it" and "reconnects on return to the foreground when disconnected"
      - `quiet-reconnect.pbt.test.tsx` (Property 12), `app.exploration.test.tsx`, `app.unit.test.tsx` and `tests/integration/session-persistence.integration.test.js`
      - `Board.test.tsx`, and `userRows()` and `userStatuses()` as read by `revote-ui.pbt.test.tsx`, for the users table
      - `npm run typecheck`, for `queueSection` and `RoomSocket`
      - the e2e run, which adds the Jira numbers `ABC-1` and `ABC-2` through the real server and resumes after a reload
      - D-1 and D-2
    - _Bug_Condition: X.kind = code AND NOT hasObservableEffect(X); X.kind = comment AND isEslintDirective(X)_
    - _Expected_Behavior: X' absent, or describesOnlyExisting(X') AND matchesCode(X') AND NOT isEslintDirective(X')_
    - _Preservation: D-1 and D-2 find no difference; event names, payloads, storage, console output and exports are unchanged_
    - _Requirements: 2.3, 2.4, 3.1, 3.2, 3.3, 3.7, 3.8_

  - [x] 4.4 Step 4: simplify redundant logic
    - `client/src/room/RoomController.ts`, per design Step 4:
      - `getStoredValue` calls the validator once and returns its result when it is truthy, else `null`. Keep the empty-value check before the validator, the try/catch and its warning: a missing key must never reach a validator, and D-1 compares `console.warn` calls.
      - `getStoredEmoji` and `getStoredRoomId` use the default validator. `getStoredUserName` passes `(val) => val.trim() || null`.
      - Delete the `getClientId()` wrapper method, import `getClientId` without the `getStableClientId` alias, and call it in `start()`.
      - `setRoomCreatedButton` sets `enabled: false` and `label: 'Room Created'` in one assignment.
      - Drop `this.socket &&` in `resumeSessionIfDisconnected`, and `!this.socket ||` in `finalize` and `requestRevote`. Keep `typeof this.socket.connect === 'function'`, because `connect` is optional in `RoomSocket` and the `Board.test.tsx` fake has none.
      - The create timeout in `createRoom()` uses `RECONNECTION_TIMEOUT_MS` instead of `5000`. Keep the constant's name.
      - Delete the extra blank line before `exportPdf()`.
    - `client/src/components/StatusChip.tsx`: use `PILL_COLOR[pill.kind]` without `?? 'blue'`.
    - Design check (differential): D-1, base against the working tree, in a fresh copy. It passes.
    - Step gate as `step4`: the inventory equals `step3`.
    - Guarded by:
      - `RoomController.test.ts`: "resumes a stored participant session and rejoins on connect", "facilitator deep link shows main and footer and auto-joins on connect", "emits room:create, then room:created replaces the URL and auto-joins", "ends the loading state after 5 s without a response", "submitEntry joins, disables the name and restores the entry after the timeout", "keeps the selection and toasts when disconnected, emits and resets when connected", "requestRevote guards, emits with an ack and toasts a rejection" and "reconnects on return to the foreground when disconnected"
      - the re-vote, delete and finalize UI property and unit tests, and `Board.test.tsx` for the pills
      - the e2e run and D-1
    - _Bug_Condition: X.kind = code AND (computesValueTwice(X) OR guardCannotFail(X) OR repeatsNamedConstant(X))_
    - _Expected_Behavior: computesEachValueOnce(X') AND everyGuardCanFail(X') AND usesOneNamedConstant(X')_
    - _Preservation: the same order of operations, emitted events, payloads, timer durations and toast text (D-1)_
    - _Requirements: 2.5, 3.1, 3.2, 3.3, 3.5, 3.7_

  - [x] 4.5 Step 5: key users-table rows by user id
    - First copy `$SCRATCH/checks/board-key-case.tsx` into `client/src/components/Board.test.tsx` unchanged. Run `npx vitest --run client/src/components/Board.test.tsx`, and confirm that the new case fails on the still-unfixed `UsersPanel` the same way it failed in task 2.
    - `client/src/room/types.ts`: add `KeyedUser`, a `User` plus `id`. The id is the user's key in `RoomState.users`: the clientId, or the socket id when a client sent none.
    - `client/src/room/derive.ts`: `splitUsers` iterates `Object.entries` and returns `KeyedUser` lists, with the same comparator and the same stable sort.
    - `client/src/components/UsersPanel.tsx`: use `key={user.id}`. Keep the element id positional (`user-facilitator-<i>` and `user-voter-<i>`), which also keeps clientIds out of the DOM. Content and `aria-label` stay the same.
    - `client/src/room/derive.test.ts`: the case "splits moderators from voters, each sorted by name" also asserts the ids `['z']` and `['y', 'x']`. Keep its title.
    - The new Board case now passes.
    - Confirm that the plan's Users row from Step 2 ("rows keyed by user id") now matches `UsersPanel.tsx`.
    - Design check (differential): D-3, base against the working tree, in a fresh copy. It passes.
    - Step gate as `step5`: the inventory equals `step4` plus one line, the new Board case.
    - Guarded by: the new Board case, `derive.test.ts`, the existing `Board.test.tsx` cases, `userStatuses()` in `revote-ui.pbt.test.tsx`, the e2e `userRow()` lookups and D-3
    - _Bug_Condition: X = users-table row key AND X.keyedBy = position_
    - _Expected_Behavior: X'.keyedBy = userId AND rowElementIds, rowOrder, rowContent and accessibleNames are unchanged_
    - _Preservation: equal table HTML after every broadcast (D-3)_
    - _Requirements: 2.6, 3.1, 3.11_

  - [ ] 4.6 Step 6: re-point the three property tests at `RoomController`
    - Accessor: in the store API section of `RoomController.ts`, next to `getSnapshot`, add `getSessionState(): string { return this.machine.getState(); }` with the design's doc comment. `git grep -n getSessionState -- client/src ':(exclude)client/src/test'` must show only the definition.
    - Harness, `client/src/test/harness.tsx`, per design Step 6:
      - A private `seedPage` that `bootApp` and the new `startController(options: BootOptions)` share, so the two loads cannot drift. `startController` creates `new RoomController({ socket })` on the harness fake socket (`createFakeSocket`) and calls `start()` without rendering, and returns `{ socket, controller, dispose }`. `disposeAll()` disposes these too.
      - `newTab()` clears both stores, then sets `flaps_client_id` to `getClientId()`.
      - `connectSocket(socket)` and `dropSocket(socket)` set `socket.connected`, then fire `connect`, or `disconnect` with `'transport close'`.
      - `reachSessionState(target, options)` drives a controller along the design's path table, using only public controller methods and socket events on the current tab's storage. It connects right after each load and throws unless `getSessionState()` equals `target`. Options: `variant`, `room`, `modKey`, `name` and `emoji`.
      - Before writing the new tests, run the harness importers (`client/src/test/*.test.tsx`, `tests/integration/create-join-flow.integration.test.js` and `tests/integration/session-persistence.integration.test.js`). They must pass with an unchanged inventory, which shows that `bootApp` behaves as before.
    - New files in `client/src/test/`, with the inputs, tests and left-out inputs from design Step 6:
      - `bootstrap.pbt.test.ts` (Property 10, Task 5.6, Requirements 7.1 and 7.4) has 4 tests: resume; fresh, with no emit assertion for `/room/R?mod=K`; the same stored clientId over two reloads; and examples. It leaves out two-room histories and localStorage joined flags (K5) and blank stored names, which FLAPS never writes. A tab that only opened a fresh facilitator link stores nothing (K4), which is the same as no history.
      - `join-guard.pbt.test.ts` (Property 6, Task 5.3, Requirement 4.3) has 3 tests: blank names in all six states for `join()` and `submitEntry()`; joinable names; and examples. It drops the non-string case, because `setName(value: string)` cannot receive one and Property 5 in `public/tests/session-identity.pbt.test.js` still covers `isJoinable` on non-strings.
      - `reconnect-payload.pbt.test.ts` (Property 11, Task 5.7, Requirement 8.2) has 3 tests: from DISCONNECTED over 1–3 cycles, with and without a reload; other states, where the session state is unchanged and no emit is asserted; and an example. It leaves out remembered defaults from another tab (K6) and fresh facilitator links (K4).
    - Rules for the three files (design Step 6):
      - Start with `// @vitest-environment jsdom`. Use the environment's storage with no stubs, call `newTab()` at the start of every case, dispose every controller, and use no fake timers.
      - Room ids have 5 characters and moderator keys 18, from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (`randomId` in `server.js`). Names have 1–20 characters with at least one non-whitespace. Emojis come from `EMOJIS`.
      - Keep each header's property text, the `Spec: create-join-flow-overhaul (Task 5.x)` line, the `Feature: create-join-flow-overhaul, Property N` tag in the `describe` name, each original test's `Validates: Requirements` comment, and `NUM_RUNS = 100`. Each header describes the current approach and names the inputs it leaves out with the known issue behind each. No header names a deleted file, because the final static grep covers `client/src/test`.
      - Silence `console.warn` around cases that fire `disconnect`, and restore it afterwards.
    - Run the three files: every property passes its 100 runs.
    - Design check (mutations M1–M6, design Fix Checking): in a fresh working-tree copy, apply each mutation alone with `mutate.mjs` and run the three new files. Each mutation must fail at least the test the design names: M1 fails bootstrap test 1, M2 bootstrap test 2, M3 join-guard test 1, M4 and M5 reconnect test 1, and M6 reconnect test 2. Record the failing tests for each mutation. If a mutation survives, strengthen the test that should catch it, within the claims 2.8 allows. Never change `RoomController` beyond the accessor.
    - Confirm that `$SCRATCH/exploration.md` holds the mirror-insensitivity result from task 2. Then delete `public/tests/bootstrap.pbt.test.js`, `public/tests/join-guard.pbt.test.js` and `public/tests/reconnect-payload.pbt.test.js` with file deletions.
    - Confirm that the README `client/src/test/` row from Step 2 now matches the three new files.
    - Step gate as `step6`: the inventory equals `step5` minus the 11 mirror-test lines plus the 10 new lines.
    - Guarded by: the three new files, the mutation checks, the inventory count, the harness importers and the gate
    - _Bug_Condition: X.kind = propertyTest AND claimsPropertyOf(X, RoomController) AND NOT imports(X, RoomController)_
    - _Expected_Behavior: drives(X', RoomController) AND keepsPropertyClaims(X', X) as narrowed by 2.8 (design D1) AND sameTags(X', X) AND runsPerProperty(X') >= 100 AND usesEnvironmentStorage(X') AND failsWhenBroken(X', M1–M6)_
    - _Preservation: RoomController behavior is unchanged (the accessor only reads); bootApp behaves as before for its importers; the file layout changes only by the three moved tests_
    - _Requirements: 2.7, 2.8, 3.9, 3.11, 3.15_

  - [ ] 4.7 Verify the bug condition exploration checks now pass
    - **Property 1: Expected Behavior** - Leftovers removed and properties checked against RoomController
    - **IMPORTANT**: Re-run the SAME checks from task 2 - do NOT write new checks
    - `static-grep.sh` prints nothing.
    - The code probes find none of the removed code.
    - Doc probes: the plan is marked complete, maps the final points to `ToggleButtonGroup` and has a section 10 with K1–K6. The README lists `client/src/styles/` and `docs/design-reference/`. `ls .kiro/specs` shows four folders, without `codebase-housekeeping`.
    - The Board key case passes in the repo.
    - Mutations: run `mutate.mjs` M1–M6 against the final tree. The re-pointed tests catch each one, as in 4.6 (the mirror tests no longer exist).
    - Delete `mutate.mjs`, `board-key-case.tsx`, `$SCRATCH/base` and every mutation copy (last use).
    - **EXPECTED OUTCOME**: Every check PASSES (confirms the bug is fixed)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12_

  - [ ] 4.8 Verify the preservation checks still pass
    - **Property 2: Preservation** - Runtime behavior unchanged
    - **IMPORTANT**: Re-run the SAME checks from task 3 - do NOT write new checks
    - Run D-1, D-2 and D-3 once more, base against the final tree, in a fresh copy. The comment-only checker is not re-run: it passed in 4.1 and 4.2, and Steps 3–6 change code by design.
    - Confirm the per-step records: the comment-only check passed in 4.1 and 4.2, D-1 and D-2 in 4.3, D-1 in 4.4 and D-3 in 4.5.
    - Delete D-1, D-2, D-3 and their copies (last use).
    - **EXPECTED OUTCOME**: All checks PASS (confirms no regressions)
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.7, 3.8, 3.11, 3.15_

- [ ] 5. Run the final gate (design Step 7)
  - Run the step gate as `final`:
    - `npm run typecheck` exits 0.
    - `npm test` passes at 30 files / 252 tests, or at the task 1 baseline with the same deltas. `diff $SCRATCH/inventory-step0.txt $SCRATCH/inventory-final.txt` shows exactly the 11 removed mirror-test lines, the 10 re-pointed lines and the Board key case.
    - `npm run build` succeeds.
    - `npm run e2e` passes with `ROOMS_STATE_FILE` pointed at a temporary path in `$SCRATCH`, and `.rooms-state.json` is unchanged.
  - `static-grep.sh` prints nothing.
  - Jetstream scans of `client/src`, without the test files, print nothing: raw `<button`, `<input`, `<select`, `<label` or `<textarea` elements; `style={{`; imports from `node_modules` paths or `@jetstream/<package>/` subpaths; and hex, `rgb(` or `rgba(` colors in `.tsx` and `.css` files.
  - Unchanged files: `git diff --quiet "$BASE" -- package.json package-lock.json` exits 0; `git ls-files .kiro/specs` lists only `post-migration-cleanup` files; and the `.agents/` hash list equals `$SCRATCH/agents.sha`.
  - Layout: `git status --porcelain` lists only the files design Steps 1–6 name: the edited files, the three deleted mirror tests, the deleted `codebase-housekeeping` files and the three new `client/src/test/*.pbt.test.ts` files, plus this spec's own folder while it is untracked.
  - Keep the results for the task 6 report.
  - _Requirements: 3.9, 3.10, 3.11, 3.12, 3.13, 3.16_

- [ ] 6. Checkpoint - Present the diff for review and leave it uncommitted
  - Present `git status`, `git diff --stat` and the full `git diff`, including the content of the new files.
  - Report the base commit, the baseline and final counts, every step's gate result, the comment-only and differential results, the mutation table, the exploration counterexamples, the K1–K6 entries, and any deviation from the design, such as a different baseline or a design claim that the installed Jetstream files contradicted.
  - Ask the user to confirm the two narrowed assertions (design D1): the bootstrap test asserts only "enters INITIAL" for fresh facilitator links, and the reconnect test makes no emit assertion outside DISCONNECTED.
  - Do not commit, stage, stash or revert anything. Commit only if the user explicitly approves it, and then only what they approve.
  - After presenting the report, delete `$SCRATCH`. Nothing from it goes into `REPO`.
  - Ensure all tests pass; ask the user if questions arise.
  - _Requirements: 3.14_

## Notes

Expected test inventory after each step, from the reviewed baseline:

| After | Test files | Tests | Allowed inventory change |
| --- | --- | --- | --- |
| Task 1 (`step0`) | 30 | 252 | Baseline |
| Steps 1–4 | 30 | 252 | None |
| Step 5 | 30 | 253 | Adds the Board key case |
| Step 6 | 30 | 252 | Removes 11 mirror tests in `public/tests/` (bootstrap 4, join-guard 4, reconnect-payload 3) and adds 10 in `client/src/test/` (bootstrap 4, join-guard 3, reconnect-payload 3) |

- If task 1 records a baseline other than 30 files / 252 tests, apply the same deltas to it.
- Static grep: 72 lines when this plan was written; use the count recorded in task 1 as the baseline. After Step 1 it prints the 4 ESLint directive lines and the 6 mirror-test lines; after Step 3, only the 6 mirror-test lines; after Step 6, nothing.
- Decisions carried into the tasks:
  - Reconnect test: keep "a connect from any state other than DISCONNECTED leaves the session state unchanged" and drop "emits nothing" (user decision).
  - Bootstrap test: keep "emits nothing" only for fresh participant links and the home page; a fresh facilitator link asserts only "enters INITIAL". The user chose the reconnect rule and the design applied the same rule here, so task 6 asks the user to confirm it.
  - The read-only `getSessionState()` accessor is allowed (design D2).
  - K1–K6 are recorded in section 10 of the plan and not fixed. The new tests leave out the storage states that trigger them, and each test header names what it leaves out.
  - Scope: no splitting of `RoomController.ts` or `server.js`; no UI, protocol or file-layout changes beyond the three moved tests and the deleted spec; no dependency upgrades.
- The e2e command also sets `FLAPS_E2E_SCREENSHOTS` and `--output`, so screenshots and Playwright results go to `$SCRATCH` instead of `test-results/` in the repo.
- Each step's gate runs the build and the e2e run as well as typecheck, tests and the inventory diff, because design Working Rule 3 requires the full gate after every step and Steps 3–5 name the e2e run as a guard.
- Design correction: the README `.kiro/` row must list `skills/` as well, because `.kiro/skills/` is tracked.
- Updates after commit 4b92b00 (repository cleanup). These supersede the design where they conflict:
  - The three completed specs are deleted. Requirement 3.16 now covers `.agents/` only. The spec references in test headers (`Spec: create-join-flow-overhaul ...`) stay as written and resolve through git history.
  - `.agents/tasks/flaps-react-migration/` is deleted, so the A4/A8/A9 notes the design cites no longer exist. Step 1 removes those citations as planned; take any replacement wording from the code, not the notes.
  - The plan's status line and the line-2 header comments of `RoomController.ts` and `derive.ts` already differ from the design's "Today" text. Locate those rows by the surrounding comment and apply the design's "Change" wording over the current text.
  - `CNAME` is deleted and `.dockerignore` is new. Step 2's README layout table adds a `.dockerignore` row and does not list `CNAME`.
