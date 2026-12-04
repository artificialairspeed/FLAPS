# Bugfix Requirements Document

## Introduction

FLAPS has finished moving from the vanilla JavaScript client to a React 19 + TypeScript client built only from Jetstream 5.4.1 components. The app is stable, but the code, tests and docs still carry leftovers from the migration:

- Comments that describe deleted files (`public/app.js`, `public/index.html`, `public/tests/app.unit.test.js`) as current, cite migration decision ids (A4, A8, A9) that exist only in untracked local notes, or contradict the code they sit on.
- Code with no observable effect, redundant logic, ESLint directives in a repository without ESLint, and a React list keyed by position.
- Three property-based tests in `public/tests/` that check hand-written copies of the deleted `app.js` wiring, so Properties 6, 10 and 11 of `create-join-flow-overhaul` are never checked against the shipped `RoomController`.
- A migration plan still marked "DRAFT" whose component mapping and layout-exception tables no longer match the code, an incomplete README layout table, and an obsolete tracked spec (`.kiro/specs/codebase-housekeeping/`) whose open tasks target `public/app.js`.

The impact falls on maintainers, not users: the comments and docs mislead, and three properties give false assurance. The fix is a behavior-preserving cleanup inside the existing files. It changes no UI, Socket.IO protocol or file layout, keeps `client/src/room/RoomController.ts` and `server.js` as single modules, and upgrades no dependency (react, react-dom and every `@jetstream/*` package are already at their latest versions). Real bugs found during the review are recorded as known issues and not fixed. Baseline on the current tree: `npm run typecheck` exits 0 and `npm test` passes 30 files / 252 tests. Work starts only from a committed tree.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a maintainer reads comments in `client/src`, `public/`, `server.js` or the tests THEN the system presents deleted files as current (for example "`public/app.js` wires it to the socket and DOM" in `public/session-identity.js`, "same options as app.js" in `client/src/room/socket.ts`, and "Same API as public/tests/app.unit.test.js createFakeSocket" in `RoomController.test.ts`) or cites decision ids A4, A8 and A9, which no tracked document defines

1.2 WHEN a maintainer reads a comment that states a fact about the current code THEN the system states facts the code contradicts, for example that the clientId is stored in localStorage (it is stored per tab in sessionStorage), that no story-queue handler is rate limited (add and edit are), that the disconnect grace period is about 45 s (it is 1 hour), that the page zoom is set on `.flaps-main` (it is set on `.flaps-fit`), and that `-mt-5` is a "Jetstream spacing token" (it is a Jetstream spacing utility class)

1.3 WHEN a maintainer reads `RoomController.ts` or the client test harness THEN the system shows `eslint-disable` and `eslint-enable` directives, although ESLint is not installed, around `any` types in `RoomSocket` and the harness

1.4 WHEN the code runs THEN the system carries code with no observable effect: a `pagehide` listener whose body does nothing, a `RoomController.isReconnecting` field that is written but never read, an `ariaRowLabel` on users-table rows that Jetstream applies only to the expand button of an expandable table, an exported harness helper (`queueSection`) that nothing calls, and `sanitizeString` branches in `server.js` that no caller reaches

1.5 WHEN a maintainer reads the client controller and the status chip THEN the system shows logic more complex than its behavior needs, for example a validator evaluated twice in `getStoredValue`, guards against a socket that always exists, a fallback for a pill kind that the type rules out, and a create timeout written as `5000` next to a join timeout that uses `RECONNECTION_TIMEOUT_MS` for the same value

1.6 WHEN the users table renders a broadcast THEN the system keys each row by its position in a name-sorted list, although every user has an id (its key in the `room:state` users record)

1.7 WHEN `public/tests/bootstrap.pbt.test.js`, `join-guard.pbt.test.js` and `reconnect-payload.pbt.test.js` run THEN the system checks Properties 10, 6 and 11 against local copies (`bootstrap()`, `attemptJoin()`, `reconnect()`) of wiring from the deleted `public/app.js` instead of against `RoomController`, and two of these files each carry a copied `localStorage` stub that never reaches the clientId, which lives in sessionStorage

1.8 WHEN `reconnect-payload.pbt.test.js` asserts that a reconnect attempt from any state other than DISCONNECTED emits nothing, or `bootstrap.pbt.test.js` asserts that every load without a stored joined session emits nothing, THEN the system asserts behaviors that Properties 11 and 10 do not state and only the local copies have: the shipped `RoomController` re-emits `room:join` on the first connect of a resumed session, as Property 10 requires, and on every connect of a facilitator link, including a facilitator link loaded without a stored session

1.9 WHEN a maintainer reads `docs/react-migration-plan.md` THEN the system shows "Status: DRAFT for approval" with a 24-file / 186-test baseline, a section 4 mapping that still lists the SideNav product name and user slot and a SegmentedControl for final points, and a section 9 exceptions table that lists two removed elements (the SideNav user slot and the VotePanel label span), omits the SideNav logo images, the `app.css` override of the SideNav image wrapper, the deck wrappers and the board panel borders, and states that the exceptions use no px values although `app.css` now has a 744 px media query

1.10 WHEN a maintainer reads the README layout table THEN the system omits `client/src/styles/` and `docs/design-reference/`, and its descriptions of `client/src/components/` and `tests/` leave out the footer and hooks, the exploration tests, and the integration tests that drive the React client

1.11 WHEN a maintainer lists `.kiro/specs/` THEN the system shows `codebase-housekeeping`, a tracked spec for the removed vanilla client whose unchecked tasks 6.3 to 11 target `public/app.js`, which no longer exists

1.12 WHEN the review finds a real bug THEN the system records it nowhere tracked; for example the `reconnect_failed` listener is attached to the Socket, but Socket.IO v4 emits that event only on the Manager, so the "Unable to rejoin" toast, the session reset and the `reconnect-failed` notification never appear in production, and the share-link action reports "✓ Link copied to clipboard!" even when both copy methods fail

### Expected Behavior (Correct)

2.1 WHEN a maintainer reads comments in `client/src`, `public/`, `server.js` or the tests THEN the system SHALL describe only files and code that exist; a comment that cites a deleted file or an untracked decision id SHALL be removed, or rewritten to state its reason directly when the reason still applies, and a comment that maps a retained spec's wording onto the current UI SHALL stay

2.2 WHEN a maintainer reads a comment that states a fact about the current code THEN the system SHALL state only facts that match the code

2.3 WHEN a maintainer reads `RoomController.ts` or the client test harness THEN the system SHALL contain no ESLint directives, and an `any` type SHALL be replaced by a stricter type only where `npm run typecheck` still exits 0 and runtime behavior is unchanged

2.4 WHEN the code runs THEN the system SHALL carry only code that has an observable effect; code that some input can still reach, including a stored value that FLAPS no longer writes (such as a `flaps_joined_<ROOM>` flag in localStorage), SHALL stay with an accurate comment

2.5 WHEN a maintainer reads the client controller and the status chip THEN the system SHALL compute each value once, contain no guard that cannot fail, and use one named constant for each shared value, simplified within the same file and keeping the order of operations, emitted events, payloads, timer durations and toast text

2.6 WHEN the users table renders a broadcast THEN the system SHALL key each row by the user's id, while row element ids, order, content and accessible names stay as they are today

2.7 WHEN the bootstrap, join-guard and reconnect-payload property tests run THEN the system SHALL check each property against the shipped `RoomController`, driven through the client test harness or through a fake socket and window; SHALL keep the claims that the spec's property statement makes, the `Feature: create-join-flow-overhaul, Property N` tags, the `Validates: Requirements` lines and at least 100 runs per property; SHALL use the test environment's storage instead of copied stubs; and MAY move the files to `client/src/test/` and rename them. A read-only session-state accessor MAY be added to `RoomController` only if a property cannot be observed through the controller's snapshot and emitted events, and only if the accessor changes no runtime behavior

2.8 WHEN a re-pointed test reaches an assertion that its spec property does not state and the shipped `RoomController` does not satisfy THEN the cleanup SHALL leave `RoomController` unchanged and SHALL keep only the part of the assertion that the controller satisfies: the reconnect-payload test SHALL assert that a connect from any state other than DISCONNECTED leaves the session state unchanged and SHALL make no assertion about what that connect emits, and the bootstrap test SHALL assert that a load without a stored joined session emits nothing on connect only for a participant link or the home page, and only that it enters INITIAL for a facilitator link

2.9 WHEN a maintainer reads `docs/react-migration-plan.md` THEN the system SHALL mark the migration complete and say which sections are the historical plan and which are kept current, and sections 4 and 9 SHALL match the code: each mapping row names the components and props the code uses, each plain element the UI renders in place of a Jetstream component has an exception row, no removed element is listed, and every claim about `app.css` matches its content

2.10 WHEN a maintainer reads the README layout table THEN the system SHALL list every directory of the app's source, styles, tests and docs, including `client/src/styles/` and `docs/design-reference/`, each with a description that matches its contents

2.11 WHEN a maintainer lists `.kiro/specs/` THEN the system SHALL NOT contain `codebase-housekeeping`

2.12 WHEN the review finds a real bug THEN the cleanup SHALL record it in a known-issues list in `docs/react-migration-plan.md`, with a comment at the affected code where that helps a reader, and SHALL NOT fix it

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a user creates, joins, votes, reveals, clears, finalizes, re-votes, edits, deletes, exports or shares in a room THEN the system SHALL CONTINUE TO render the same UI, with the same text, accessible names, element ids, visibility and enabled states, at every breakpoint

3.2 WHEN the client and server exchange messages THEN the system SHALL CONTINUE TO use the same Socket.IO event names, payload shapes, acknowledgements and emit order, and the same HTTP routes, static serving of `dist/` and response headers

3.3 WHEN the client reads or writes browser storage THEN the system SHALL CONTINUE TO use the same `flaps_*` keys in the same stores with the same values, including reading a `flaps_joined_<ROOM>` flag from localStorage before sessionStorage

3.4 WHEN the server saves or restores rooms THEN the system SHALL CONTINUE TO read and write `.rooms-state.json` in the same shape

3.5 WHEN a toast or timer fires THEN the system SHALL CONTINUE TO show the same toast strings and kinds, show each toast for 4 s and drop it from state after 4.3 s, and keep the 5 s create and join timeouts, the 2 s "Reconnected" pill and the 100 ms name-focus request

3.6 WHEN a queue is exported THEN the system SHALL CONTINUE TO produce the same report HTML for the same queue, metadata and asset base

3.7 WHEN storage, sockets or persistence fail THEN the system SHALL CONTINUE TO write the same console warnings and errors, which are diagnostics and not leftover debug logging

3.8 WHEN server or client code imports the shared modules in `public/`, or a test imports `server.js`, THEN the system SHALL CONTINUE TO provide the same exports with the same behavior

3.9 WHEN the cleanup is complete THEN the system SHALL CONTINUE TO have the same file layout, with `RoomController.ts` and `server.js` as single modules, except for the moved or renamed property tests and the deleted obsolete spec

3.10 WHEN UI code uses Jetstream THEN the system SHALL CONTINUE TO import only from `@jetstream/*` package names, use no deprecated props, render no raw `button`, `input`, `select`, `label` or `textarea` and no `style={{}}` on Jetstream components, and keep each section 9 exception unless a 5.4.1 component covers it, taking component names, imports and props from `.kiro/jetstream-manifest.json` and the installed type declarations as the final authority

3.11 WHEN the test suites run THEN the system SHALL CONTINUE TO pass every test that passes today, change the test inventory only for the re-pointed property tests and for tests whose covered code changed, and keep every spec traceability tag in the retained tests

3.12 WHEN the cleanup is complete THEN the system SHALL CONTINUE TO pass the final gate: `npm run typecheck` exits 0, `npm test` passes, `npm run build` succeeds and `npm run e2e` passes

3.13 WHEN dependencies are installed THEN the system SHALL CONTINUE TO install the versions locked in `package.json` and `package-lock.json`

3.14 WHEN the cleanup starts THEN the system SHALL CONTINUE TO keep the user's uncommitted changes intact: work begins only from a clean, committed tree, stops and asks the user to commit if the tree is not clean, and never commits, stashes or discards the user's changes

3.15 WHEN a known issue's trigger occurs, such as reconnection attempts running out or both copy methods failing, THEN the system SHALL CONTINUE TO behave exactly as it does today

3.16 WHEN a maintainer reads the retained specs (`clear-revote-finalized-story`, `create-join-flow-overhaul`, `session-persistence-on-tab-inactive`) or `.agents/` THEN the system SHALL CONTINUE TO hold them unchanged
