---
name: jetstream-component-lookup
description: Helps developers find and use Jetstream Design System components correctly. Activates when a message involves UI, components, layout, form, dialog, modal, table, navigation, date, filter, notification, input, or button — even without the word 'Jetstream'.
---

# Jetstream Component Lookup

## Data Sources

Answers are derived from the component manifest at `.kiro/jetstream-manifest.json` — the single manifest data source. `npx @jetstream/cli init` installs the version-matched manifest to this path.

### Resolving the manifest

Apply one consistent rule across both states:

- **Manifest present** at `.kiro/jetstream-manifest.json` — resolve every component name, import path, and prop from that manifest.
- **Manifest absent** — fall back immediately to the active Jetstream steering conventions, and do not fabricate component names, import paths, or props. If the steering conventions cannot resolve the requested component, state clearly that you cannot resolve it and direct the user to the official Jetstream documentation or to regenerate the manifest (re-run `npx @jetstream/cli init`) — never fabricate a component name, import path, or prop.

## Instructions

When this skill activates, follow these steps in order:

### Step 1 — Look up the component

Search `.kiro/jetstream-manifest.json` for a component matching the query by
`name` or `aliases`. If the manifest is absent, fall back to the active Jetstream steering
conventions per the "Resolving the manifest" rule above. If the manifest is present but no
match is found, say so clearly — do not fabricate a component name, import path, or prop.

### Step 2 — Return name, import, props, and usage example

For every resolved component, your answer MUST include:

1. The correct import statement from the manifest `importPath` field — never guess or use internal
   paths.
2. The key props relevant to the query (required props first).
3. A fenced code block usage example constructed from the component name and its props from the manifest.

## Common Query Mappings

These are known natural language queries and the components they map to:

| Query | Component | Key detail |
|---|---|---|
| "confirmation dialog" | Modal | Use `blockClose` prop, not `dismissible={false}` |
| "tabular data" / "data table" | DataTable | Declarative JSX, not config array |
| "error message" / "show an error" | InlineNotification | Prop is `messageType="error"`, not `variant` |
| "date picker" / "date range" | DatePicker + DateTimeProvider | Provider wrapper required |
| "filter panel" / "filters" | FilterDrawer | From `@jetstream/filters` |
| "nav item" / "NavItem" | NavOption | No NavItem export exists |
