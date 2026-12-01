---
inclusion: spec
name: jetstream-upgrades
description: Jetstream upgrade workflow and the "codemods are the source of truth" rule. Applies when upgrading @jetstream/* packages to a new version.
---

# Jetstream Upgrade Playbook

Steering rules for AI agents driving a Jetstream version upgrade. Follow this playbook exactly — do not improvise the upgrade flow or hand-edit component APIs from memory.

The upgrade is deterministic: the `jetstream migrate` and `jetstream upgrade` commands produce the migration guide, the spec, and the mechanical codemods. Your job is to run them in order and review the result, not to guess at what changed between versions.

## Running the CLI

These commands come from the `@jetstream/cli` package. After a one-shot `npx @jetstream/cli init`, the `jetstream` binary is **not on `PATH`** — never run a bare `jetstream ...` command. Invoke every command through `npx` with the target version pinned **exactly**:

```bash
npx --yes @jetstream/cli@<cli-version> <command>
```

`<cli-version>` is the exact `@jetstream/*` version you are upgrading **to** (for example `5.3.0`, or a prerelease such as `5.3.0-RC.1`); the CLI is versioned in lockstep with the library. Pin an exact version — a bare name or a range (`@jetstream/cli@5.3`) may not resolve against the internal registry. If `@jetstream/cli` is already a project dependency, `npx jetstream <command>` runs the local binary instead.

---

## The Four-Step Workflow

Perform these four steps in this exact order. Do not skip a step or reorder them.

### 1. Run migrate

Obtain the machine-readable migration guide for the resolved version range. Persist it so it can be referenced during the rest of the flow.

```bash
npx --yes @jetstream/cli@<cli-version> migrate --out
```

This resolves the `from` and `to` versions, chains and merges the per-step migration documents, and writes the merged guide JSON to `.kiro/migrations/jetstream-<from>-to-<to>.json`. The guide is the authoritative record of every breaking change, deprecation, and new feature for the range.

### 2. Build spec

Generate the reviewable upgrade spec from the guide.

```bash
npx --yes @jetstream/cli@<cli-version> upgrade
```

This writes a spec to `.kiro/specs/jetstream-upgrade-<from>-to-<to>/` containing one checkable task per breaking change (ordered by component), a separated section of deduplicated deprecation follow-ups, and optional adoption notes for new features. The spec is the work list — nothing is silently missed and each step can be verified independently.

### 3. Apply codemods

The `jetstream upgrade` command applies only the mechanical, unambiguous codemods automatically. Mechanical changes are exactly `prop_renamed` and `export_renamed`; everything else (`prop_removed`, `prop_type_changed`, `prop_required`, `component_removed`, and all deprecations) is recorded as a task for deliberate review and is never auto-edited.

Do not hand-apply changes that the engine leaves as tasks. Work them one at a time through the generated spec so each is reviewed on its own.

### 4. Verify

A TypeScript type-check runs between mechanical codemod steps to catch a failing change before subsequent changes compound the problem. If a step's type-check reports errors, the engine halts and preserves the edits already applied — resolve the reported errors before continuing.

After the command completes, present the generated spec files and the applied source-code diff for review. Leave the changes uncommitted and unmerged until the user approves them.

---

## Codemods Are the Source of Truth

The generated codemods are the source of truth for the changes to apply. Trust the guide and the codemods the tooling produces — do not substitute your own recollection of the component API or infer changes from unrelated context.

- **Prop changes are determined from the generated codemods, not hand-guessed.** When a prop is renamed, removed, retyped, or made required, take that fact from the codemod entry in the guide — never guess the new prop name, its type, or which component it applies to.
- Import and export renames likewise come from the codemods, applied only to the components and symbols the guide names.
- **Prop-level deprecations are follow-ups, not breaking changes.** A deprecated prop still works in the target version. Deprecation entries appear in the spec's deprecation follow-ups section for review; they do not block the upgrade and are not part of the breaking-change tasks. Some entries have no replacement, removal version, or migration notes. Treat those as "stop using this" and do not invent the missing details.
- If the manifest at `.kiro/jetstream-manifest.json` is absent, continue from the guide codemods as the authoritative change source and do not fabricate component names, import paths, or props.
