# FLAPS
FLAPS is a planning-poker / story-estimation app for teams. An Express + Socket.IO
server keeps room state and broadcasts vote and re-vote events in real time. The
browser client is a React 19 + TypeScript app built with Vite, and its UI comes
only from the Southwest Jetstream Design System (`@jetstream/*` 5.4).

## Requirements
- Node.js 20.19 or later (matches the `engines` field in `package.json`).
- Access to the Southwest Nexus registry. The `@jetstream/*` packages are not on
  the public npm registry; `.npmrc` points the `@jetstream` scope at
  `https://nexus-tools.swacorp.com/repository/all-npm`. Connect to the VPN first.
- Node must trust the corporate CA. Set `NODE_USE_SYSTEM_CA=1` on every npm/npx
  command that reaches Nexus. Do not set `strict-ssl=false`.

## Install
```bash
NODE_USE_SYSTEM_CA=1 npm install
```

## Scripts
| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server for the client (hot reload). It proxies `/socket.io` to `http://localhost:3000`, so run `npm run dev:server` alongside it. |
| `npm run dev:server` | Starts the Express + Socket.IO server on port 3000. |
| `npm run typecheck` | `tsc` over `client/src` and `vite.config.ts`. |
| `npm run build` | Type-checks, then builds the client into `dist/`. |
| `npm start` | Runs `server.js`, which serves `dist/`. Run `npm run build` first. |
| `npm test` | Runs the Vitest suite once (unit, property-based, integration, and React component tests). |
| `npm run e2e` | Playwright two-browser-session run (facilitator + participant) against a fresh build on port 3100. Uses the installed Google Chrome (`channel: 'chrome'`), so no browser download is needed. Screenshots go to `test-results/screenshots/`, or to the directory in `FLAPS_E2E_SCREENSHOTS`. |

Production-style run:
```bash
npm run build
npm start            # http://localhost:3000
PORT=8080 npm start  # any other port
```

## Layout
| Path | Contents |
| --- | --- |
| `server.js` | Express app, serving of the built client from `dist/`, and all Socket.IO room/voting handlers |
| `client/index.html` | Vite entry HTML |
| `client/public/` | Static images copied to the `dist/` root (icons, logos) |
| `client/src/main.tsx`, `App.tsx` | Creates the socket and `RoomController`, mounts the Jetstream providers |
| `client/src/room/` | `RoomController` (socket, session machine, storage, timers, toasts), types, constants, pure derivations, React context |
| `client/src/components/` | Jetstream UI: shell, room bar, story queue, vote panel, users table |
| `client/src/export/` | Markdown download and printable PDF report builders |
| `client/src/test/` | Test harness (fake socket) and the React component / property-based tests |
| `public/` | Shared pure ES modules used by both server and client (`session-identity.js`, `session-machine.js`, `story-revote.js`) and their tests. It is not served to browsers. |
| `tests/` | Server unit, property-based, and integration tests |
| `e2e/` | Playwright end-to-end tests; config in `playwright.config.ts` |
| `docs/react-migration-plan.md` | Migration design, Jetstream component mapping, and recorded layout exceptions |
| `dist/` | Build output (gitignored) |

## Deployment note
Installing dependencies needs the Nexus registry. A host that cannot reach Nexus
(for example the current Railway deployment) cannot run `npm install`, so it cannot
build or start this version. Deploy from an environment with Nexus access, or ship a
prebuilt `dist/` together with an install that already contains `@jetstream/*`.
