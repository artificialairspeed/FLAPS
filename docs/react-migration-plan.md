# FLAPS → React + Jetstream migration plan

Status: complete. Sections 1–3 and 5–8 are the plan as approved, kept as history. Sections 4, 9 and 10 are kept
current with the code. Branch: `react-migration` (off `main` @ a468e25).
Baseline when the plan was written: 24 test files, 186 tests, all passing.

## 1. Goal and constraints

- Replace the vanilla-JS client in `public/` with a React app.
- All UI is built from `@jetstream/*` components (v5.4.1). No other UI library, no raw
  `<button>/<input>/<select>`, no `style={{}}` on Jetstream components, no hardcoded colors
  or spacing (Jetstream conventions steering).
- Server (`server.js`) and the Socket.IO event protocol stay unchanged.

## 2. Environment facts (verified)

| Item | Finding |
| --- | --- |
| Registry | `@jetstream:registry=https://nexus-tools.swacorp.com/repository/all-npm` (VPN only, anonymous read) |
| TLS | Corporate CA in the chain. `NODE_USE_SYSTEM_CA=1` (Node 24) makes npm work. Do not disable strict SSL. |
| Packages needed | `@jetstream/core`, `themes`, `icons`, `navigation` (header/tabs if used). `tables` only if the user list or queue becomes a DataTable. |
| Peer deps | `react` 17–19, `react-dom`, `@emotion/react`, `@emotion/styled`, `@floating-ui/react-dom`, `react-select` |
| Setup | Wrap app in `SWAThemeProvider`; `AppContainer` applies global styles |
| Not in Jetstream (by design) | routing, global state, drag and drop, charts. Endorsed libs: React Router, Redux Toolkit, Vitest, Testing Library, Playwright |

## 3. Proposed architecture

- Vite + React 19 (Vite is the Jetstream-endorsed build tool family). Output `dist/`; `server.js` serves `dist/` instead of `public/`.
- Client code in `client/src/`. Keep the three pure modules unchanged and reuse them as-is:
  `session-identity.js`, `session-machine.js`, `story-revote.js` (and their 6 PBT files).
- `socket.io-client` replaces the `/socket.io/socket.io.js` global.
- State: one `useRoom()` hook / context wrapping the socket, `session-machine`, and the `room:state` snapshot. This replaces the module-level globals in `app.js` (`currentRoom`, `myVote`, `modKey`, ...).
- No router needed (single page; room comes from the URL/query as today).

## 4. UI mapping (FLAPS UI → Jetstream)

Verified against the installed `node_modules/@jetstream/*` 5.4.1 type declarations (final authority) and
`.kiro/jetstream-manifest.json` (5.4.1). Implemented in `client/src/components/`.

| FLAPS UI | Jetstream component and props | Notes |
| --- | --- | --- |
| Shell (brand, nav) | `SideNav id="flaps-nav" useBanner={false} customProductImageExpanded={<img ... 136×136>} customProductImageCollapsed={<img ... 32×32>} height={100} expanded onExpandChange aria-label="FLAPS navigation"`, one `NavOption id="nav-room" label="Estimation Room" icon={{ iconName: 'list' }} isPrimaryOption expanded active` in `primaryActions` | No `productName` and no `beforePrimarySlot`. The logo images are plain `img` elements (section 9). `NavOption` reads its own `expanded` prop, so it is passed explicitly. `height` uses the theme's unit (vh). |
| Page header | `Breadcrumbs links={[<Link href="/">FLAPS</Link>, <Link href={pathname + search} aria-current="page" onClick={preventDefault}>Room ID</Link>]}`, `Header level={1}` | Breadcrumbs styles the last `a` as the current page, so both items are `Link`s. The current crumb does not navigate, and its href is the full current URL so it keeps the facilitator's `?mod=` key. |
| Room bar | `Dropdown id="emoji" label="Choose your emoji" options value onChange`, `Input id="name" label="Your Name" maxLength={20} autoComplete="name"`, `Button id="createRoomBtn"/"joinBtn" buttonType="primary" isLoading loadingText="Loading..."`, `Button id="shareParticipantBtn" buttonType="secondary" iconName="link-03" iconPosition="left"` | Visibility, enabled state and labels come only from `snap.controls`. `Input` has its own visible `label`, so no `Label`. |
| Content panel | `Tabs tabs={[{ tabTitle: 'Estimate', content: <ContentAreaContainer><Board/></ContentAreaContainer> }]}` | One folder tab joined to the slate (`steel400`) panel. |
| Section headings + status pills | `Header level={2}` for sections, `Header level={3}` for subsections, + `Chip color="blue"\|"green"\|"yellow"` (pill kind `''`/`good`/`warn`) | `Chip status` is deprecated in 5.4; `color` is used. |
| Counts (queue groups, users) | `Badge num={n} maxNumberShown={99}` | |
| Add story form | `Input id="jiraNumber" label="Jira Number" placeholder="Jira #" maxLength={12}` (sanitized, caret restored in a layout effect), `Button id="addToQueueBtn" buttonType="primary" iconName="plus" iconPosition="left"` "Add Story To Queue", `Input id="storyTitle" label="Story Title" maxLength={100}` | Facilitator only. |
| Queue groups | `Header level={4}` + `Badge` inside the heading `span`, a labelled `ul` of `Card id status={active ? 'selected' : undefined} contentPadding="0"` (body wrapper stops clicks/Enter so Card 5.4 never toggles its own selected outline) | Both groups stay visible. Empty texts use `Text`. |
| Queue actions | `DestructiveIconButton buttonType="tertiary" customIcon={<Icon name="trash-01-line" aria-label="Delete story" role="img"/>}`, `IconButton buttonType="secondary" customIcon={<Icon name="edit-02-line" aria-label="Edit story" role="img"/>}`, `Button buttonType="primary"` "Vote", `Button buttonType="secondary" iconName="refresh-cw-02" iconPosition="left"` "Re-Vote", final value `Chip color="blue"` "Final N" | `customIcon` keeps `iconName` unset, so `Button` does not force `aria-label="<icon> button"`. Delete is immediate (no `Modal`). |
| Inline edit | two `Input`s + `Button buttonType="primary"` "Save" + `Button buttonType="tertiary"` "Cancel" | Enter in either field saves. |
| Export | `Button buttonType="secondary" iconName="download-01" iconPosition="left"` "Export .pdf", disabled when the queue is empty | |
| Voting deck | Inside the `max-w-sm flaps-deck-scale` wrapper (section 9): `ToggleButtonGroup label="Voting deck" toggles=[{ id: 'vote-i', label, selected, disabled, showIndicator: false, onChange }]` | Toggles render `button aria-pressed`. |
| Reveal / Clear | `Button id="revealBtn" buttonType="primary"`, `Button id="clearBtn" buttonType="secondary"` "Clear / Revote" | Facilitator only. |
| Results | `dl` metrics row (exception, section 9); values in `Text`, final value in `Chip color="blue"` | No stat primitive in 5.4. |
| Final points | In the same `max-w-sm flaps-deck-scale` wrapper: `ToggleButtonGroup label="Select final points" toggles=[{ id: 'final-<v>', label, selected, disabled, showIndicator: false, onChange }]` over the numeric deck values | Choosing a value finalizes at once; un-pressing does nothing. It replaced `SegmentedControl`, which keeps every segment on one row. |
| Users | `DataTable aria-label="Connected users" consolidated tall` > `DataTableHeader` (User, Role, Vote) > `DataTableRow aria-label={userAriaLabel(...)}` > `DataTableColumn`; Away = `Chip color="yellow"` | Rows are keyed by user id; element ids stay `user-<role>-<index>`. No pagination (rooms are small). |
| Toasts | `ToastPortal toasts=[{ id, messageType, children, visible, duration: 4, overridePersistentType: true, onClose }]` from the controller snapshot | `overridePersistentType` lets error/warning toasts auto-dismiss as before. No `ToastProvider`. |
| Reconnect failure | `InlineNotification id="reconnect-failed" messageType="error" visible` | Only while `snap.reconnectFailed`. Never shown in production; see K1 (section 10). |
| Footer | `footer` + `img` + `Link` | `Link` (styled `a`) is exported from core but missing from the manifest. |
| Providers | `BreakpointProvider` > `SWAThemeProvider theme="jetstream" forceDark` > `AppContainer` | `SWAThemeProvider` calls `useBreakpoint()`. |

Manifest gaps: `AppContainer`, `ContentAreaContainer`, `Link`, `Text`, `ToastProvider` are exported but absent
from `.kiro/jetstream-manifest.json`. Jetstream `Button` fills its container (`width: 100%`), so buttons inside flex rows sit in a
`shrink-0` wrapper (section 9).

## 5. Phases

0. **Scaffold.** Vite + React + `.npmrc`, install Jetstream and peers, `SWAThemeProvider`, empty shell, `socket.io-client`, Vitest + Testing Library config. Server serves `dist/`. Run `jetstream init` to add the Kiro toolkit to `.kiro/`.
1. **Logic port.** Move the three pure modules; keep their 6 PBT files green. Extract export logic (md and PDF report builders) from `app.js` into `export-queue.js` with unit tests.
2. **State layer.** `useRoom()` hook with socket events (`room:create/join/state`, `vote:*`, `storyQueue:*`), reconnect handling, session persistence.
3. **Screens.** Header/room bar → Story form and queue → Vote deck/results/finalize → Users → Footer.
4. **Tests.** Rewrite the 12 `public/tests/app.*` / UI tests as Testing Library tests. Keep the same behaviors and properties (revote UI, delete-finalized UI, join guard, quiet reconnect, reconnect payload, bootstrap). Server tests untouched.
5. **Cutover.** Delete `public/app.js`, `index.html`, `styles.css`. Update README, scripts (`dev`, `build`, `start`, `test`), CNAME/deploy notes.

Verification at each phase: `npm test` green. At the end: a manual run with two browser sessions (create, join, vote, reveal, revote, finalize, export).

## 6. Risks

- **Test rewrite is the largest cost.** ~6,900 lines of client tests drive DOM ids/classes directly. They are rewritten against roles and labels.
- **Styling parity.** `styles.css` (943 lines) goes away. The look will follow Jetstream themes, so the app will look different.
- **Export PDF** builds a standalone HTML report with its own CSS. That is output, not app UI. I would keep it as a string template.
- **Jetstream prop surface** is large and strict; some behaviors (loading buttons, emoji in `Dropdown`, `ToggleButton` semantics) need checking on first use.

## 7. Decisions (made by the user)

1. **TypeScript** for the React client.
2. **State:** React context/hooks around the existing `session-machine` module. No Redux.
3. **Layout gaps:** user deferred; implementer uses best judgement. Prefer Jetstream layout primitives
   (`Pane`, `SideNav`, `Card`, etc.). Use a plain element plus theme tokens/utility classes only where no
   primitive exists, and list each such case in section 9 below.
4. **Look:** match the existing Jetstream app aesthetic described in section 8 as closely as possible.
5. **Story delete:** stays immediate. No confirmation modal.
6. **Execution:** multi-step workflow.

## 8. Design reference (from user screenshots of the "TRIO" Jetstream app)

The user supplied screenshots of an internal Jetstream React app (TRIO). They are in
`docs/design-reference/` (01–07 are app pages; 08–09 are Chrome DevTools "CSS overview" captures of the
same app). File names are descriptive but were assigned by capture order; trust the image content.

**Measured palette and type (from 08/09).** Use these to pick the matching Jetstream theme tokens; do not
hardcode the hex values in app code.

| Role | Values seen |
| --- | --- |
| Backgrounds | `#ffbf00` (primary button yellow), `#7b8b90` (disabled gray), `#34495e` (content panel), `#2b3d4f`, `#213346` (side nav / darker surfaces), `#15273f` (page background) |
| Text | `#ffffff`, `#bdc7c9` (muted), `#83bbf1` (light-blue links / active / accents), `#808080`, `#2b3d4f`, `#213346`, `#000000` |
| Fills (icons) | `#ffffff`, `#83bbf1`, `#000000` |
| Borders | `#eeeeee`, `#ffbf00`, `#bdc7c9`, `#83bbf1` (secondary button outline), `#7b8b90` |
| Font | `"Open Sans", open-sans, sans-serif` |
| Sizes / line heights | 16px/24px body (most common), 12px/18px small labels and table headers, 20px, 28px and 32px titles |
| Weights | 400, 600, 700 |
| Breakpoints in use | 743/744px, 1439/1440px; theme follows `prefers-color-scheme` (dark here) |

Written description of 01–07:

**Shell**
- Dark theme throughout. Page background is a deep navy. A slightly lighter slate-blue content panel holds
  each page's main content.
- Persistent left **SideNav** (darker navy): brand block at the top ("Southwest" wordmark with heart logo and
  the product name "TRIO" under it), then the signed-in user's name with a person icon, then nav items each
  with a small icon. The active item has a lighter background and a light-blue left accent bar. A
  "Collapse <" control sits at the bottom.
- Main area, top to bottom: **Breadcrumbs** ("Dashboard > Bid Publisher", current page in white, links in
  light blue), a large light-weight white **page title** ("Bid Publisher"), then optional **Tabs**, then the
  content panel.

**Tabs**
- Top-level tabs look like folder tabs: the active tab shares the panel's slate color and joins it; inactive
  tabs are darker.
- Second-level tabs inside a panel are text tabs with an underline on the active one.

**Buttons**
- Primary: Southwest yellow/gold fill, dark text, optional leading icon ("+ Add Position", "Publish").
- Secondary: transparent with a light-blue outline and light text ("+ Publish New Slots", "Back", "Export",
  "Filters").
- Disabled: muted gray fill ("Next").
- Text/link actions: light-blue text, optionally with an icon ("Cancel", "Leave & Edit Bid List" with a pencil).
- Two-option toggles ("Due | Bid", "By Qualification | By Employee"): segmented control, active segment
  light-blue fill, inactive dark navy.

**Tables (DataTable)**
- Small uppercase column headers with sort arrows; the active sort column header is light blue.
- Rows separated by thin dividers; one row can be highlighted darker. Optional leading checkbox column and a
  trailing kebab (vertical three dots) menu per row.
- Pagination footer: "Rows per page: [10 v]  1-10 of 27" on the left, "[1 v] of 3 pages  < >" on the right.
- Status cell shown as light-blue text with an icon (lock icon + "Locked").

**Forms and wizards**
- Wizard pages have a **ProgressTracker** across the top of the panel (step 1 "Define Slots" with a warning
  icon, a connecting line, step 2 "Review Slots" with a number).
- Panel section heading in medium white text ("Define Slots", "Slots Publishing History").
- Field group labels are small uppercase ("BID LIST TYPE", "BID MONTH", "SOURCE").
- Vertical **RadioGroup**s, including nested radios. **Dropdown** with placeholder "Select a Master Plan".
- **SearchInput** with a magnifier icon ("Search employee ID or name").
- Panel footer: thin divider line; "Cancel" link on the left; "Back" (secondary) and "Next"/"Publish"
  (primary) on the right.

**Feedback**
- **InlineNotification** error: red outlined box with a red circled-x icon and message text.
- Summary stats row: label over value in columns separated by thin vertical dividers; error values shown in
  red with a red underline.

## 9. Layout exceptions (plain elements where Jetstream has no primitive)

Every entry uses only Jetstream utility classes (from `@jetstream/themes`) and `var(--colors-*)` tokens in
`client/src/styles/app.css`. Jetstream components get no inline styles. The only inline styles are the `--flaps-zoom`
property that `useFitZoom` sets on the fit layer and the clipboard textarea's programmatic styles. Colors come only
from `var(--colors-*)`. The only px values are the 744 px media query and the logo images' `width` and `height`
attributes.

| Element | Where | Why no primitive | Classes / tokens |
| --- | --- | --- | --- |
| `div` main column | `AppShell.tsx`, sibling of `SideNav` inside `AppContainer` (which is `display: flex` from md up) | No page-frame primitive; `Pane` is a drawer | `flaps-main` (flex 1, min-width 0; never scrolls from md up, the page scrolls below md) |
| `div` fit layer | `AppShell.tsx`, inside `flaps-main`; `useFitZoom` sets `--flaps-zoom` so the room fits the column | No scale-to-fit primitive | `flaps-fit` (stretches to the column, `zoom: var(--flaps-zoom)`) |
| `main` | `AppShell.tsx`, holds breadcrumbs, title, room bar, tabs | Landmark element; no primitive | `flex flex-col gap-4 px-24 pt-24 shrink-0` |
| `div` footer slot | `AppShell.tsx`, after `main`; always rendered so `useFitZoom` can measure it | Spacer for the footer; no primitive | `mt-auto shrink-0 px-24 pt-4 pb-16` |
| `img` SideNav logos | `AppShell.tsx` `customProductImageExpanded` (136×136) and `customProductImageCollapsed` (32×32) | Jetstream has no image component | `flaps-nav-logo`; expanded logo also `-mt-5` |
| SideNav product-image wrapper override | `app.css`, `#flaps-nav div:has(> .flaps-nav-logo)` | Jetstream 5.4.1 caps the wrapper at `max-height: 24px` and adds a 14 px right margin when there is no product name; no prop changes either | `max-height: none; margin-right: 0` |
| `@media screen and (min-width: 744px)` | `app.css`, `.flaps-main` clipping from md up | 744 px is Jetstream's `md.min`; a CSS media query cannot read a token | `overflow: hidden` then `overflow: clip` |
| `div role="group"` room bar row and field wrappers | `RoomBar.tsx` | No toolbar/form-row primitive | `flex flex-wrap items-end gap-4`; field widths `w-128`, `w-xs` |
| `div` button slots | around each `Button` in flex rows (`RoomBar`, `StoryPanel`, `StoryCard`, `StoryEditForm`, `VotePanel`) | `Button` is `width: 100%` and has no `className`/`fullWidth={false}` sizing to opt out | `shrink-0` |
| `div` grid row and columns | `Board.tsx` | Grid is AppContainer global classes, not a component | `grid__row`, `grid__column-5/4/3`, `grid__column-12--md`/`-6--md`, `grid__column-12--sm`; each panel `p-24 border border-solid rounded-lg flaps-divider` |
| `section` + header row | `StoryPanel`, `VotePanel`, `UsersPanel`, queue groups (`aria-labelledby` on a `span id` inside `Header`, since `Header` has no `id`) | `Card`/`SectionBar` do not match the TRIO panel look | `flex flex-col gap-4`; header row `flex items-center justify-between gap-2`; queue groups: section `flex flex-col gap-2`, heading span `flex items-center gap-2`, groups wrapper `flex flex-col gap-4` |
| `span aria-live="polite"` | around status `Chip`s (`StatusChip.tsx`) and count `Badge`s | `Chip`/`Badge` have no live-region prop | none |
| `div` deck wrappers | `VotePanel.tsx`, around the voting deck and the final points `ToggleButtonGroup` | `ToggleButtonGroup` has no width or scale prop | `max-w-sm flaps-deck-scale` (`zoom: 1.3`) |
| `div` story form rows | `StoryPanel.tsx` (Jira # + Add button; title) | No form-row primitive | `flex flex-col gap-3`, `flex flex-wrap items-end gap-3`, `w-160` |
| `ul` / `li` | queue groups in `StoryPanel.tsx` | Jetstream `List` renders only `listType`/`children` and drops `aria-label`, which names each group ("Stories needing an estimate", "Stories with a finalized estimate") | `list-none m-0 p-0 flex flex-col gap-2` |
| `div`/`span` card body and action row | `StoryCard.tsx` | `Card` has no layout slots for a title block plus actions | `flex items-center justify-between gap-3`, `flex flex-col min-w-0`, `truncate`, `text-sm font-semibold text-gray-600`, actions `flex items-center gap-2 shrink-0`, chip `shrink-0 whitespace-nowrap` |
| `div` story card body wrapper | `StoryCard.tsx`, the only child of `Card` (`contentPadding="0"`) | `Card` 5.4 keeps its own selected state and toggles the selected outline on any click or Enter that reaches it (no prop turns this off, and `CardProps` accepts no `onKeyDown`); the outline must mark only the active story, so the wrapper stops click and keydown propagation. Known gap: `Card` always sets `tabIndex=0`, so each card is a tab stop with no action, and Enter while the Card container itself has focus still toggles the outline. No 5.4 prop disables this; it needs an upstream Jetstream fix (a controlled `isSelected`/`selectable={false}` prop) | `p-24` (the padding `Card` would have applied) |
| `div` inline-edit rows | `StoryEditForm.tsx` | No form-row primitive | `flex flex-col gap-3`, `flex flex-wrap items-end gap-3`, `w-160`, `flex-1 min-w-48`, `flex items-center gap-2` |
| `div role="group"` export group + label `span` | `StoryPanel.tsx` | No button-group primitive | `flex flex-wrap items-center gap-2`; label `text-sm uppercase font-semibold text-gray-600` |
| `div` reveal/clear row, finalize block | `VotePanel.tsx` | No button-group primitive | `flex flex-wrap items-center gap-2`, `flex flex-col gap-2` |
| `dl` / `div` / `dt` / `dd` metrics row | `MetricsRow.tsx` | No stat/metrics primitive in 5.4 (TRIO summary row: label over value, thin vertical dividers) | `flex flex-wrap m-0`, cells `flex flex-col gap-1 px-16 py-4`, dividers `border-l border-solid flaps-divider` (`var(--colors-gray600)`), label `text-xs uppercase font-semibold text-gray-600`, value in `Text` |
| `span` user cell | `UsersPanel.tsx` (emoji `aria-hidden`, name, Away chip) | Cell content is free-form | `flex items-center gap-2` |
| `footer`, `div`, `span`, `img` | `AppFooter.tsx` (app icon, Kiro and GitHub logos) | No footer or image component | `flex flex-wrap items-center justify-between gap-4 mt-16 pt-16 border-t border-solid flaps-divider`; images `w-24 h-24`, `w-20 h-20 rounded` |
| clipboard fallback `textarea` | `RoomController.copyToClipboard` (created with `document.createElement`, removed right after `execCommand('copy')`) | Not rendered UI; legacy clipboard path | `style.position = 'fixed'`, `style.opacity = '0'` set programmatically |

## 10. Known issues (recorded, not fixed)

None of these is fixed; each trigger behaves as described.

| Id | Issue | Where and trigger |
| --- | --- | --- |
| K1 | The reconnect-failure path never runs in production. | `RoomController.start()` binds `reconnect_failed` on the Socket, but socket.io-client 4.8.4 emits it only on the Manager, and `reconnectionAttempts` defaults to Infinity. The "Unable to rejoin. Please join manually." toast, the session reset and the `reconnect-failed` notification never appear. Tests reach them by firing the event on the fake socket. |
| K2 | The share action reports success when the copy failed. | `RoomController.copyShareLink` shows "✓ Link copied to clipboard!" after `copyToClipboard` has swallowed both a Clipboard API failure and an `execCommand('copy')` failure. |
| K3 | React logs a DOM-nesting warning for the users table. | Jetstream 5.4.1 `DataTable` renders its `tr` rows directly under `table`, with no `tbody`. Rendering works; development builds and tests log the warning. The fix belongs upstream. |
| K4 | A facilitator link opened in a tab without a stored session leaves the session machine in INITIAL. | `handleConnect` auto-joins, but `room:state` has no transition from INITIAL, and `RoomController.applyInitialRoleView` presets `userJoined`, so `saveJoinedState` never runs. A disconnect then shows the pre-join Name and Join controls until the next `room:state`, and every reload of the tab starts fresh. |
| K5 | A joined flag without a matching session record blocks joining. | `start()` resumes on a `flaps_joined_<ROOM>` flag in either store (`hasStoredJoinedSession`), but `handleParticipantReconnection` also needs `flaps_room_id` to equal the room and a stored name. Without them the tab shows the pre-join controls with Join disabled while the machine stays in RESUMING, where `syncEntryEnabledFromName` never re-enables Join. Trigger: a tab joins room A, then room B, then opens room A's link again (`join()` clears only the current room's flag), or a localStorage flag from an older build. |
| K6 | Another tab's remembered defaults leak into a resumed session. | localStorage `flaps_name` and `flaps_emoji` are shared by all tabs and pre-fill a resumed session (`RoomController.prefillRememberedDefaults`). After a reload, a participant's first `room:state` saves the remembered name as the tab's `flaps_user_name`, so later reconnects send it, and a facilitator's rejoin sends the remembered emoji. Trigger: another tab joined with a different name or emoji in between. |
