# FLAPS → React + Jetstream migration plan

Status: DRAFT for approval. Branch: `react-migration` (off `main` @ a468e25).
Baseline: 24 test files, 186 tests, all passing.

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

## 4. UI mapping (index.html + app.js → Jetstream)

Component names come from the 5.4 manifest. Exact props get confirmed against
`manifests/5.4.json` while implementing each piece.

| FLAPS UI today | Jetstream component |
| --- | --- |
| `<header>` brand + room bar | `Header` / `BrandLogo` (core), `Pane` for layout |
| Emoji `<select>` (24 options) | `Dropdown` |
| Name `<input>`, Jira #, Story title | `Label` + `Input` |
| Create Room / Join / Reveal / Clear | `Button` (variants primary/secondary) |
| Share participant link | `Button` + clipboard; confirmation via toast |
| Section cards (Story, Vote, Users) | `Card` (or `SectionBar` + `Pane`) |
| `.pill` status text | `Badge` or `Tag` |
| Voting deck buttons (active state) | `ToggleButtonGroup` / `ToggleButton` |
| Final points chips (radiogroup) | `RadioGroup` + `Radio`, or `SegmentedControl` |
| Story queue (pending / done groups) | `Accordion` or `CollapsibleSection` + `List`; per-story `Card` |
| Queue item actions (set active, edit, revote, delete) | `IconButton`, `DestructiveIconButton`, `Tooltip` |
| Inline story edit | `Input` in the card; `Textarea` if needed |
| Delete confirmation (new, optional) | `Modal` |
| Users list grouped by role/vote | `List` or `DataTable` |
| Vote metrics / final chip | `Chip` / `Badge` |
| Toasts (`showToast`) | `Toast` / `ToastPortal` + `ToastProvider` |
| Reconnect / error banner | `InlineNotification` / `StatusMessage` |
| Loading state on buttons | `Button` loading prop (verify) or `ProgressSpinner` |
| Footer (logos, GitHub link) | `Pane` + `LinkCss`; images via `img` if Jetstream has no image component |

Known gaps (need a decision, see section 7): footer, page grid layout, and the deck's card look.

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

To be filled in by the implementer.
