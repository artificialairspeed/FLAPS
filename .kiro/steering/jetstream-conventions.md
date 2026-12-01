---
inclusion: auto
name: jetstream-conventions
description: Jetstream Design System component usage patterns, import conventions, and styling rules. Use when building UI with @jetstream packages.
---

# Jetstream Design System Conventions

Steering rules for AI agents working with Jetstream components. Follow these patterns exactly — do not fall back to generic React patterns.

---

## Negative Rules

Rules the AI agent MUST NOT violate when generating Jetstream code.

### Styling
- No `style={{}}` on Jetstream components — inline styles bypass the component's internal theming and can cause style conflicts. Use the component's own props (`className`, variant props, etc.) to influence appearance.
- No hardcoded colors or spacing inside Jetstream component props — pass semantic values via props rather than hardcoded hex or pixel values. For your own surrounding layout, use your project's standard styling approach (CSS modules, Tailwind, etc.).

```tsx
<Modal style={{ background: '#fff', padding: '24px' }} open={isOpen} bodyContent={content} />
```

Use the component's own props instead:

```tsx
<Modal open={isOpen} width={480} align="left" bodyContent={content} />
```

### Layout
- No raw `<div>` for layout — use Jetstream layout components (e.g. `Pane`, `SideNav`, `FilterDrawer`). Only use `<div>` when a layout primitive does not exist for the use case.

### Imports
- Never import from internal paths — always import from `@jetstream/*` package names, never relative paths into node_modules or other packages.

```tsx
import { Modal } from '../../node_modules/@jetstream/core/src/modal/Modal';
import { useTheme } from '../../../themes/src/theme-provider/ThemeProvider';
```

Import from package names instead:

```tsx
import { Modal } from '@jetstream/core';
import { useTheme } from '@jetstream/themes';
```

- No re-exporting Jetstream components in wrappers that hide props — do not wrap and re-export Jetstream components with a narrowed or hardcoded prop interface. Consumers must have access to the full prop surface.

```tsx
export const MyModal = ({ open, children }) => (
  <Modal open={open} bodyContent={children} />
);
```

Pass through the full props instead:

```tsx
export const MyModal = (props: ModalProps) => <Modal {...props} />;
```

---

## Composition Patterns

### Dialog / Modal

`Modal` from `@jetstream/core` uses a slot-based API. Pass content via `bodyContent` and `footerContent` props — do not nest children directly.

```tsx
import { Modal } from '@jetstream/core';

const [isOpen, setIsOpen] = useState(false);

<Modal
  open={isOpen}
  id="confirm-dialog"
  title="Confirm Action"
  width={480}
  align="left"
  bodyContent={<p>Are you sure you want to proceed?</p>}
  footerContent={
    <>
      <Button onClick={handleConfirm}>Confirm</Button>
      <Button onClick={() => setIsOpen(false)} variant="secondary">Cancel</Button>
    </>
  }
  closeFn={() => setIsOpen(false)}
/>
```

Key props: `open` (required), `bodyContent` (required), `closeFn`, `footerContent`, `title`, `width`, `align`, `hasBackdrop`, `blockClose`, `showClose`.

---

### DataTable — Column Definitions and Row Data

Compose `DataTable` → `DataTableHeader` → `DataTableRow` → `DataTableColumn`. Column definitions go on `DataTableHeader` via `dataTableHeaderOptions`. Each row needs an `id`.

```tsx
import {
  DataTable,
  DataTableHeader,
  DataTableRow,
  DataTableColumn,
} from '@jetstream/tables';
import type { DataTableHeaderOption } from '@jetstream/tables';

const headerOptions: DataTableHeaderOption[] = [
  { id: 'name',   title: 'Name',   sortable: true,  sortDirection: 'ascending' },
  { id: 'status', title: 'Status', sortable: false },
];

<DataTable
  onSort={(col, dir) => handleSort(col, dir)}
  onRowClick={(rowId) => handleRowClick(rowId)}
  selectedRows={selectedIds}
  loading={isLoading}
  emptyMessage={<span>No results found.</span>}
>
  <DataTableHeader dataTableHeaderOptions={headerOptions} />
  {rows.map((row) => (
    <DataTableRow key={row.id} id={row.id}>
      <DataTableColumn>{row.name}</DataTableColumn>
      <DataTableColumn>{row.status}</DataTableColumn>
    </DataTableRow>
  ))}
</DataTable>
```

Key `DataTable` props: `children`, `onSort`, `onRowClick`, `onRowSelect`, `selectedRows`, `loading`, `error`, `emptyMessage`, `expandableTable`, `consolidated`.

---

### Form Layouts

Use Jetstream form components — never raw `<input>`, `<select>`, or `<label>` elements, and never bare `<div>` wrappers. Pair `Label` with each field via `htmlFor`.

```tsx
import { Label, Input, Dropdown } from '@jetstream/core';

<form>
  <Label htmlFor="first-name">First Name</Label>
  <Input
    id="first-name"
    value={firstName}
    onChange={(e) => setFirstName(e.target.value)}
  />

  <Label htmlFor="travel-class">Travel Class</Label>
  <Dropdown
    id="travel-class"
    label="Select class"
    value={travelClass}
    onChange={setTravelClass}
    options={travelClassOptions}
  />
</form>
```

---

### Navigation Hierarchy

`SideNav` → `NavOption` (primary) → `NavOption` with `childOptions` (nested). Pass primary nav items as `primaryActions` and secondary items as `secondaryActions`. Use `expanded` + `onExpandChange` for controlled collapse behavior.

```tsx
import { SideNav } from '@jetstream/navigation';
import { NavOption } from '@jetstream/navigation';

const [expanded, setExpanded] = useState(true);

<SideNav
  id="main-nav"
  productName="My App"
  expanded={expanded}
  onExpandChange={setExpanded}
  primaryActions={[
    <NavOption
      key="dashboard"
      id="dashboard"
      label="Dashboard"
      icon={{ iconName: 'home' }}
      isPrimaryOption
      active={currentPath === '/dashboard'}
      as={Link}
      to="/dashboard"
    />,
    <NavOption
      key="flights"
      id="flights"
      label="Flights"
      icon={{ iconName: 'list' }} {/* replace with your app's flight icon name */}
      isPrimaryOption
      childOptions={[
        <NavOption key="search" id="search" label="Search" icon={{ iconName: 'search' }} />,
        <NavOption key="manage" id="manage" label="Manage" icon={{ iconName: 'edit' }} />,
      ]}
    />,
  ]}
  secondaryActions={[
    <NavOption
      key="settings"
      id="settings"
      label="Settings"
      icon={{ iconName: 'settings' }}
      isPrimaryOption={false}
      isSecondaryOption
    />,
  ]}
/>
```

Key `SideNav` props: `id` (required), `primaryActions`, `secondaryActions`, `expanded`, `onExpandChange`, `productName`, `useBanner`, `aria-label`.

Key `NavOption` props: `label`, `icon`, `id`, `active`, `isPrimaryOption`, `childOptions`, `expanded`, `as`, `to`.

---

### DatePicker with Provider Pattern

`DatePicker` from `@jetstream/date-pickers` **requires** a `DateTimeProvider` wrapping the tree, given a `dateAdapter` — `BaseAdapterDayjs` from `@date-io/dayjs` (Day.js) or `BaseAdapterDateFns` from `@date-io/date-fns` (date-fns). Wrap once at the app or feature root — not per `DatePicker` instance. Never render `DatePicker` without the provider.

```tsx
import { DateTimeProvider, DatePicker } from '@jetstream/date-pickers';
import BaseAdapterDayjs from '@date-io/dayjs';
import { Dayjs } from 'dayjs';

// Wrap once at the app or feature root — not per DatePicker instance
<DateTimeProvider dateAdapter={BaseAdapterDayjs}>
  <DatePicker id="departure-date" date={date} onDateChange={setDate} />
</DateTimeProvider>
```

Key props: `id` (required), `date`, `onDateChange` (required), `label`, `allowDirectEntry`, `displayDateFormat`, `minDate`, `maxDate`, `required`, `disabled`, `onValidationChange`, `shouldDisableDate`.

---

## Component Reference

<!-- TODO: The generated component manifest will be referenced here. See manifest.json story for implementation. -->
