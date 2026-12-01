---
name: jetstream-install
description: Drives an end-to-end, reviewable installation of the Jetstream Design System into a consuming application. Activates on installation intent — phrases such as 'install Jetstream', 'set up Jetstream', or 'add Jetstream to my app'. Gathers the optional @jetstream/* modules, the package manager, and the date library it needs, then configures the internal registry, installs the packages with their peer dependencies, and wires the providers into the app root — leaving every change reviewable and uncommitted.
---

# Jetstream Install

Sets up the Jetstream Design System in a consuming application. This skill drives
the installation for the developer: it gathers the inputs it needs, confirms a
plan, then configures the internal registry, installs the packages with their
peers, and wires the providers into the app — following the `jetstream-install`
steering playbook as the authoritative procedure.

Because the CLI ships no install command, this skill performs the edits itself
rather than delegating to a deterministic tool. It does not improvise package
names, peers, or provider props from memory: the install playbook, the
`Getting Started/Installation` page, and the component manifest are the source of
truth. Every change it makes is left uncommitted for the developer to review.

## Activation

Activate this skill when a message expresses **installation intent**, including:

- "install Jetstream" / "set up Jetstream" / "add Jetstream to my app"
- "get Jetstream into this project" / "start using Jetstream here"

Defer to a sibling skill when the request is not an install:

- A **component-usage** question (how to use a component, which prop to pass) —
  defer to the `jetstream-component-lookup` skill.
- An **upgrade** request (bump or migrate an already-installed Jetstream) —
  defer to the `jetstream-upgrade` skill.

## Data Sources

- **Install playbook** — the `jetstream-install` steering (`jetstream-install.md`):
  the authoritative procedure for the registry config, the package/peer matrix,
  the provider setup, and the guardrails this skill follows.
- **Manual installation page** — the `Getting Started/Installation` Storybook
  page, which documents the manual install path this skill automates.
- **Manifest** — the installed component API manifest at
  `.kiro/jetstream-manifest.json` (the path `npx @jetstream/cli init` installs it
  to), used to validate package names, import paths, and props.

## Instructions

When this skill activates, follow these steps in order.

### Step 1 — Confirm installation intent

Confirm the message is an install request (see **Activation** above). If it is a
component-usage question, defer to `jetstream-component-lookup`; if it is an
upgrade of an already-installed Jetstream, defer to `jetstream-upgrade`.

### Step 2 — Gather the inputs

Collect everything the install needs before touching the project:

- **Optional modules** — ask which `@jetstream/*` modules to add beyond the
  always-installed Core packages (`@jetstream/core` and `@jetstream/themes`).
  Prompt for this selection; do not assume any module set beyond the Core
  packages without confirmation.
- **Package manager** — detect it from the project's lockfile or the
  `packageManager` field in `package.json` (npm, Yarn Classic, or Yarn Berry).
  Ask only when it cannot be determined.
- **Date library** — when a date-dependent module (`@jetstream/date-pickers`,
  `@jetstream/filters`, or `@jetstream/schedules`) is selected, ask which date
  library to use (Day.js or date-fns) and its matching `@date-io` adapter.
- **Application entry file** — detect the app's root/entry file where the
  providers will be wired. Ask only when it cannot be found.

### Step 3 — Confirm the plan

Restate the resolved plan and get the developer's approval **before any edit**:

- the registry target,
- the exact package list, including the peer dependencies each selection brings,
- the file where the providers and `AppContainer` will be wired.

If a required input cannot be determined and the developer does not supply it,
**stop and ask** rather than guessing a package name, a version, or a file
location.

### Step 4 — Configure the internal registry

Point the `@jetstream` scope at the internal Nexus registry
`https://nexus-tools.swacorp.com/repository/npm-releases`, using the file that
matches the resolved package manager. If the scope is already configured, leave
it as-is — this step is idempotent.

- **npm / Yarn Classic** — `.npmrc`:

  ```ini
  @jetstream:registry=https://nexus-tools.swacorp.com/repository/npm-releases
  ```

- **Yarn Berry** — `.yarnrc.yml`:

  ```yaml
  npmScopes:
    jetstream:
      npmRegistryServer: "https://nexus-tools.swacorp.com/repository/npm-releases"
  ```

### Step 5 — Install the packages and peers

Install the Core packages plus the selected optional modules together with their
peers, using the resolved package manager's install command. Install the
development-time peers as `devDependencies`. Add the chosen date library and its
`@date-io` adapter (and `@date-io/core`) when a date-dependent module is
selected.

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

### Step 6 — Wire the providers

Wire the providers once at the application root, in this order:
`BreakpointProvider` › `SWAThemeProvider` › optional `DateTimeProvider` ›
`AppContainer`. Import the reset stylesheet alongside them. Do not add a provider
that already exists in the project.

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

Include the `DateTimeProvider` layer — and its `@date-io` import — only when a
date-dependent module is selected; for a Core-only install, omit that layer.

Use only these shipped props — do not introduce a prop outside these sets:

- `SWAThemeProvider` — `theme`, `children`, `forceDark`, `customGlobals`,
  `disableGlobals`.
- `AppContainer` — `children`, `disableGlobals`, `customGlobals`, `height`, plus
  standard `<div>` attributes.

Neither provider has a mount-target or scoping prop; if a prop is not in the sets
above, it is not part of the shipped API and must not be emitted.

### Step 7 — Refresh the manifest

Once the packages are installed, recommend — and, with the developer's go-ahead,
run — the AI toolkit's init:

```bash
npx @jetstream/cli init --force
```

`init` may run before any `@jetstream/*` package is installed. In that case it
writes the default `manifest.json` and warns that `@jetstream/core` was not
found. Re-running with `--force` after the packages are installed detects the
installed `@jetstream/core` version and writes the version-matched manifest to
`.kiro/jetstream-manifest.json`. Reference the toolkit only as `init`, with its
`--cwd` and `--force` options.

### Step 8 — Present the changes for review

Summarize what changed — the registry config, the installed dependencies, and
the provider wiring — and present it to the developer. Leave every file edit and
dependency change **uncommitted and unmerged**; never commit, merge, or push on
the developer's behalf.

### Step 9 — Fail closed when the manifest is absent

If the manifest is **not** present at `.kiro/jetstream-manifest.json`, proceed
using the install playbook and the `Getting Started/Installation` page as the
authoritative sources. Do **not** fabricate package names, versions, import
paths, or props to fill the gap, and note to the developer that manifest-based
validation was unavailable.
