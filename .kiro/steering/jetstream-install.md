---
inclusion: manual
name: jetstream-install
description: The authoritative playbook for installing Jetstream in a consuming application — registry configuration, packages, peers, and provider setup. Use when a developer asks to install Jetstream, set up Jetstream, or add Jetstream to my app.
---

# Jetstream Install Playbook

Steering for AI agents setting Jetstream up in a consuming application. The `jetstream-install` skill — and any agent asked to install Jetstream — follows this playbook as the authoritative procedure. Do not improvise the install or hand-pick package names, peers, or provider props from memory; this playbook, the `Getting Started/Installation` page, and the component manifest are the source of truth.

## Running the flow

Installation is performed **directly** against the consumer's project — there is no `jetstream install` CLI command. The steps below edit the registry config (`.npmrc` or `.yarnrc.yml`), add the packages and peers to `package.json`, and wire the providers into the application entry file.

This is the key contrast with the upgrade flow. An upgrade is deterministic and command-driven: it is orchestrated by a CLI command whose generated codemods are the source of truth, so the agent runs the command and reviews the result rather than editing APIs by hand. An install has no such command, so the agent applies the edits itself, following this playbook, and leaves them for the developer to review.

## Package and peer matrix

`@jetstream/core` and `@jetstream/themes` are always installed. Add an optional module only when the developer selects it; each module brings the additional peers listed beside it. Peers are external libraries Jetstream depends on but does not bundle — the development-time peers are added to the consumer's `package.json` as `devDependencies`.

| Selection                 | Packages                               | Additional peers                                                              |
| ------------------------- | -------------------------------------- | ----------------------------------------------------------------------------- |
| **Core (always)**         | `@jetstream/core`, `@jetstream/themes` | `@emotion/react`, `@emotion/styled`, `react-select`, `@floating-ui/react-dom` |
| `@jetstream/tables`       | + `@jetstream/tables`                  | —                                                                             |
| `@jetstream/navigation`   | + `@jetstream/navigation`              | —                                                                             |
| `@jetstream/date-pickers` | + `@jetstream/date-pickers`            | `@date-io/core`, a `@date-io` adapter + the date library (Day.js or date-fns) |
| `@jetstream/filters`      | + `@jetstream/filters`                 | date-pickers peers                                                            |
| `@jetstream/schedules`    | + `@jetstream/schedules`               | `@date-io/core` + date library                                                |
| `@jetstream/calendar`     | + `@jetstream/calendar`                | —                                                                             |
| `@jetstream/icons`        | + `@jetstream/icons`                   | —                                                                             |
| `@jetstream/assets`       | + `@jetstream/assets`                  | — (CSS utilities: reset, colors, grid, typography)                            |

## Registry configuration

The `@jetstream` scope resolves from the internal Nexus registry at `https://nexus-tools.swacorp.com/repository/npm-releases`. Detect the consumer's package manager from its lockfile or the `packageManager` field in `package.json`, and ask only when it is ambiguous — the config file and install command differ per manager.

### npm and Yarn Classic

Add the scope to `.npmrc` in the project root:

```ini
@jetstream:registry=https://nexus-tools.swacorp.com/repository/npm-releases
```

### Yarn Berry

Add the scope under `npmScopes` in `.yarnrc.yml`:

```yaml
npmScopes:
  jetstream:
    npmRegistryServer: "https://nexus-tools.swacorp.com/repository/npm-releases"
```

## Provider setup

Wire the providers once at the application root, in this order: `BreakpointProvider` › `SWAThemeProvider` › optional `DateTimeProvider` › `AppContainer`. Import the reset stylesheet alongside them.

```tsx
import "@jetstream/assets/reset.css";
import {
  BreakpointProvider,
  SWAThemeProvider,
  AppContainer,
} from "@jetstream/themes";
// date-dependent modules only:
import { DateTimeProvider } from "@jetstream/date-pickers";
import BaseAdapterDayjs from "@date-io/dayjs";

const Root = () => (
  <BreakpointProvider>
    <SWAThemeProvider>
      <DateTimeProvider dateAdapter={BaseAdapterDayjs}>
        <AppContainer>{/* app */}</AppContainer>
      </DateTimeProvider>
    </SWAThemeProvider>
  </BreakpointProvider>
);
```

The `DateTimeProvider` layer is present only when a date-dependent module (`@jetstream/date-pickers`, `@jetstream/filters`, or `@jetstream/schedules`) is selected. For a Core-only install, omit that layer and its `@date-io` imports.

Reference only these shipped props — do not introduce a prop outside these sets:

- `SWAThemeProvider` — `theme`, `children`, `forceDark`, `customGlobals`, `disableGlobals`.
- `AppContainer` — `children`, `disableGlobals`, `customGlobals`, `height`, plus standard `<div>` attributes.

There is no mount-target or scoping prop on either provider; if a prop is not in the sets above, it does not exist in the shipped API and must not be emitted.

## Ordering relative to init

The AI toolkit's manifest is produced by `npx @jetstream/cli init`. Its options are `--cwd <path>` (defaults to the current working directory) and `--force` (defaults to `false`); existing files are skipped unless `--force` is passed.

`init` may run before any `@jetstream/*` package is installed. In that case it writes the default `manifest.json` and warns that `@jetstream/core` was not found. After the packages are installed, re-run `npx @jetstream/cli init --force`: it detects the installed `@jetstream/core` version and writes the version-matched manifest to `.kiro/jetstream-manifest.json`.

## Guardrails

- Leave every file edit and dependency change reviewable, uncommitted, and unmerged. Never commit, merge, or push on the developer's behalf.
- Confirm with the developer before running any dependency-install command and before editing existing application files.
- Take package names, peers, props, and setup from this playbook, the `Getting Started/Installation` page, and the component manifest. Never fabricate package names, versions, import paths, or props.
- If the manifest at `.kiro/jetstream-manifest.json` is absent, fail closed: proceed from this playbook and the `Getting Started/Installation` page as the authoritative sources, do not fabricate identifiers to fill the gap, and note that manifest-based validation was unavailable.

## Recommended sequence

1. Configure the internal registry for the consumer's package manager.
2. Install the Core packages plus any selected modules and their peers.
3. Wire the providers and `AppContainer` at the application root.
4. Run `npx @jetstream/cli init --force` to write the version-matched manifest.
