---
name: jetstream-upgrade
description: Drives an end-to-end, reviewable upgrade of a consuming app's Jetstream Design System packages. Activates on upgrade intent — phrases such as 'upgrade Jetstream', 'bump @jetstream', or a detected @jetstream/* version change. Resolves the from/to versions, reads the migration guide, invokes the deterministic jetstream upgrade command to generate a spec, apply mechanical codemods, and type-check between steps, then surfaces deprecations and new features for review.
---

# Jetstream Upgrade

Orchestrates a Jetstream version upgrade for a consuming application. This skill
does not invent edits: it drives the deterministic `jetstream upgrade` command,
whose generated codemods are the authoritative source of truth for every change.
The skill's job is to resolve versions, run the command, and present the result
for human review.

## Running the CLI

The `migrate` and `upgrade` commands in this skill are provided by the
`@jetstream/cli` package. After a one-shot `npx @jetstream/cli init`, the
`jetstream` binary is **not on `PATH`** — so never call a bare `jetstream ...`
command (it fails with "command not found" or an npx resolution error). Invoke
every command through `npx` with the target version pinned **exactly**:

```bash
npx --yes @jetstream/cli@<cli-version> <command>
```

- `<cli-version>` is the exact `@jetstream/*` version you are upgrading **to**
  (for example `5.3.0`, or a prerelease such as `5.3.0-RC.1`). The CLI is
  versioned in lockstep with the library, so it matches your `@jetstream/core`
  target.
- Pin an **exact** version. A bare name or a range (`@jetstream/cli`,
  `@jetstream/cli@5.3`) may not resolve against the internal registry.
- If `@jetstream/cli` is already a project dependency, run the local binary with
  `npx jetstream <command>` instead.

## Activation

Activate this skill when a message expresses **upgrade intent**, including:

- "upgrade Jetstream" / "upgrade the design system" / "move to the latest Jetstream"
- "bump @jetstream" / "bump `@jetstream/core` to 5.3"
- A detected change to a `@jetstream/*` package version (for example, a modified
  `@jetstream/core` version in `package.json` or `node_modules`).

## Data Sources

- **Migration guide** — produced by the `migrate` command. Persist it with
  `npx --yes @jetstream/cli@<cli-version> migrate --out` so it can be referenced
  during the upgrade.
- **Manifest** — the installed component API manifest at
  `.kiro/jetstream-manifest.json` (the path `npx @jetstream/cli init` installs it
  to).
- **Generated spec** — written by the `upgrade` command to
  `.kiro/specs/jetstream-upgrade-<from>-to-<to>/`.

## Instructions

When this skill activates, follow these steps in order.

### Step 1 — Confirm upgrade intent

Confirm the message is an upgrade request (see **Activation** above). If it is a
component-lookup or usage question rather than an upgrade, defer to the
`jetstream-component-lookup` skill instead.

### Step 2 — Resolve the `from` and `to` versions

Determine the version the code is written against (`from`) and the target
version (`to`). Handle both timing cases:

- **Pre-bump** (the tool is run *before* the packages are updated): auto-detect
  the installed `@jetstream/core` version from the consumer's `node_modules` /
  `package.json` and use it as `from`.
- **Post-bump** (the tool is run *after* the packages are updated, so the
  installed version already equals `to`): recover the prior `@jetstream/core`
  version from the previous git revision of the dependency manifest and use it
  as `from`.

`to` defaults to the CLI's own version when a target is not given. When either
version cannot be inferred, pass it explicitly (`--from <version>` /
`--to <version>`) rather than guessing.

### Step 3 — Read the migration guide

Obtain the migration guide for the resolved range and persist it for reference:

```bash
npx --yes @jetstream/cli@<cli-version> migrate --from <from> --to <to> --out
```

This writes the merged guide JSON to
`.kiro/migrations/jetstream-<from>-to-<to>.json`. Read that file to understand
the breaking changes, deprecations, and new features in the range.

### Step 4 — Invoke the `jetstream upgrade` command

Run the deterministic upgrade command to create the spec, apply the mechanical
codemods, and type-check between steps:

```bash
npx --yes @jetstream/cli@<cli-version> upgrade --from <from> --to <to>
```

The command generates the spec under
`.kiro/specs/jetstream-upgrade-<from>-to-<to>/`, auto-applies only mechanical
codemods (`prop_renamed`, `export_renamed`), and runs a TypeScript type-check
after each applied codemod, halting if a step fails. Do not hand-edit source in
place of this command — the codemods it applies are the source of truth.

### Step 5 — Read the manifest

Read the component manifest from `.kiro/jetstream-manifest.json` to confirm
component names, import paths, and props referenced during the upgrade. Use it
to validate the changes the command produced.

### Step 6 — Surface deprecations and new features

From the guide and the generated spec:

- Surface each **deprecation** as a follow-up task (deprecated component,
  replacement, removal version, and migration notes) so it is tracked without
  blocking the upgrade.
- Surface each **new feature** as an **optional adoption note** — informational
  only, not counted as required upgrade work.

### Step 7 — Present the spec and diff for review

Present to the user, for review:

1. The generated spec files (the `tasks.md` breaking-change checklist plus the
   deprecation follow-ups and optional adoption notes).
2. The applied source-code diff produced by the mechanical codemods.

Leave the applied source-code changes **uncommitted and unmerged** until the
user has approved them. Do not commit, merge, or push on the user's behalf while
approval is outstanding.

### Step 8 — Fail closed when the manifest is absent

If the manifest is **not** present at `.kiro/jetstream-manifest.json`, continue
the upgrade using the migration-guide codemods as the authoritative change
source. Do **not** fabricate component names, import paths, or props to fill the
gap — rely only on what the guide and the `jetstream upgrade` command provide,
and note to the user that manifest-based validation was unavailable.
