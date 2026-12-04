/**
 * Shared jsdom harness for the React UI tests.
 *
 * Replaces the old pattern (inject public/index.html, stub globalThis.io,
 * import the vanilla app.js): a test boots the real <App> around a real
 * RoomController that talks to a controllable fake socket, then drives it with
 * server events and user activations and asserts on the rendered DOM.
 *
 * Usable from .test.tsx files and from the .js integration tests in tests/.
 */
import { act, render, type RenderResult } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { App } from '../App';
import { RoomController, type RoomSocket } from '../room/RoomController';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Handler = (...args: any[]) => void;

export interface SentMessage {
  event: string;
  payload: any;
  /** Every argument after the event name. */
  args: any[];
  /** The acknowledgement callback, when one was passed. */
  ack: Handler | undefined;
  hasAck: boolean;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface FakeSocket extends RoomSocket {
  connected: boolean;
  sent: SentMessage[];
  connect(): void;
  /** Simulate an incoming server/transport event (wrapped in act). */
  __trigger(event: string, ...args: unknown[]): void;
  __reset(): void;
  __of(event: string): SentMessage[];
}

/**
 * A minimal stand-in for the Socket.IO client socket: the API of the old
 * public/tests/app.unit.test.js createFakeSocket, plus ack capture.
 */
export function createFakeSocket({ connected = false }: { connected?: boolean } = {}): FakeSocket {
  const handlers: Record<string, Handler[]> = {};
  return {
    connected,
    sent: [],
    on(event: string, cb: Handler) {
      (handlers[event] ||= []).push(cb);
    },
    off(event: string, cb?: Handler) {
      if (!cb) {
        delete handlers[event];
        return;
      }
      handlers[event] = (handlers[event] || []).filter((h) => h !== cb);
    },
    emit(event: string, ...args: unknown[]) {
      const ack = args.find((a) => typeof a === 'function') as Handler | undefined;
      this.sent.push({ event, payload: args[0], args, ack, hasAck: !!ack });
      return this;
    },
    connect() {
      this.connected = true;
    },
    __trigger(event: string, ...args: unknown[]) {
      act(() => {
        (handlers[event] || []).slice().forEach((cb) => cb(...args));
      });
    },
    __reset() {
      this.sent = [];
    },
    __of(event: string) {
      return this.sent.filter((m) => m.event === event);
    },
  };
}

export interface BootOptions {
  /** URL path (and query) the page "loads" at. */
  path?: string;
  /** sessionStorage entries seeded before load (storage is cleared first). */
  session?: Record<string, string>;
  /** localStorage entries seeded before load (storage is cleared first). */
  local?: Record<string, string>;
  socket?: FakeSocket;
  /** Leave storage as it is instead of clearing it before seeding. */
  keepStorage?: boolean;
}

export interface BootedApp {
  socket: FakeSocket;
  controller: RoomController;
  view: RenderResult;
  /** Unmount and detach every controller listener and timer. */
  dispose(): void;
}

let mounted: BootedApp[] = [];

/**
 * A "page load": set the URL, seed storage, create the controller on the fake
 * socket, render <App>, then run controller.start() (the app.js load sequence).
 */
export function bootApp({ path = '/', session = {}, local = {}, socket = createFakeSocket(), keepStorage = false }: BootOptions = {}): BootedApp {
  window.history.replaceState({}, '', path);
  if (!keepStorage) {
    sessionStorage.clear();
    localStorage.clear();
  }
  Object.entries(session).forEach(([k, v]) => sessionStorage.setItem(k, v));
  Object.entries(local).forEach(([k, v]) => localStorage.setItem(k, v));

  const controller = new RoomController({ socket });
  const view = render(<App controller={controller} />);
  act(() => controller.start());

  const booted: BootedApp = {
    socket,
    controller,
    view,
    dispose() {
      view.unmount();
      controller.dispose();
      mounted = mounted.filter((b) => b !== booted);
    },
  };
  mounted.push(booted);
  return booted;
}

/** Dispose every app booted since the last call (use in afterEach/afterAll). */
export function disposeAll(): void {
  mounted.slice().forEach((b) => b.dispose());
}

/** Fire a server/transport event at the booted client, inside act. */
export function trigger(socket: FakeSocket, event: string, ...args: unknown[]): void {
  socket.__trigger(event, ...args);
}

/* ---------------------------- toasts ---------------------------- */

/** The visible toast messages, in render order (ToastPortal in document.body). */
export function toastMessages(): string[] {
  const container = document.querySelector('[data-testid="toast-container"]');
  if (!container) return [];
  return Array.from(container.querySelectorAll('[data-testid^="toast-icon-container--"]')).map(
    (icon) => icon.nextElementSibling?.textContent ?? '',
  );
}

/** Dismiss every toast currently shown (the old tests removed the .toast nodes). */
export function clearToasts(controller: RoomController): void {
  act(() => {
    controller.getSnapshot().toasts.forEach((t) => controller.dismissToast(t.id));
  });
}

/* ---------------------------- queue ---------------------------- */

const QUEUE_LIST_NAMES = {
  pending: 'Stories needing an estimate',
  done: 'Stories with a finalized estimate',
} as const;

export type QueueSectionKind = keyof typeof QUEUE_LIST_NAMES;

/** The queue list ('Need Estimate' or 'Estimate Done'), or null when not rendered. */
export function queueList(kind: QueueSectionKind): HTMLElement | null {
  return document.querySelector<HTMLElement>(`ul[aria-label="${QUEUE_LIST_NAMES[kind]}"]`);
}

/** The section wrapping a queue list (heading, count badge and list). */
export function queueSection(kind: QueueSectionKind): HTMLElement | null {
  return queueList(kind)?.closest('section') ?? null;
}

/** The rendered count badge text of a queue section, or null when not rendered. */
export function queueCount(kind: QueueSectionKind): string | null {
  const id = kind === 'pending' ? 'queuePending-count' : 'queueDone-count';
  const badge = document.getElementById(id);
  return badge ? badge.textContent : null;
}

/** The story cards in a section, excluding the per-section empty-state row. */
export function storyCards(kind: QueueSectionKind): HTMLElement[] {
  const list = queueList(kind);
  if (!list) return [];
  return Array.from(list.querySelectorAll<HTMLElement>(':scope > li')).filter((li) =>
    li.querySelector('[id^="story-"]'),
  );
}

/** The visible Jira number label and title of a story card. */
export function cardText(li: HTMLElement): { number: string; title: string } {
  const card = li.querySelector('[id^="story-"]');
  const column = card?.querySelector('.flex-col');
  const [numberEl, titleEl] = column ? Array.from(column.children) : [];
  return { number: numberEl?.textContent ?? '', title: titleEl?.textContent ?? '' };
}

/** The final-estimate chip text of a card ('Final <points>'), or null. */
export function finalChipText(li: HTMLElement): string | null {
  const chips = Array.from(li.querySelectorAll('*')).filter(
    (el) => el.children.length === 0 && /^Final /.test(el.textContent ?? ''),
  );
  return chips.length ? chips[0].textContent : null;
}

/**
 * Whether a story card carries the active-story highlight. Card renders it only
 * as an outline (no attribute), so it is read from the computed style. Every
 * story card shares its Emotion class with the cards in the same state, so the
 * computed outline is cached per class (getComputedStyle is slow in jsdom).
 */
const outlineByClass = new Map<string, boolean>();
export function isHighlighted(li: HTMLElement): boolean {
  const card = li.querySelector<HTMLElement>('[id^="story-"]');
  if (!card) return false;
  const key = card.className;
  let outlined = outlineByClass.get(key);
  if (outlined === undefined) {
    const outline = getComputedStyle(card).outline;
    outlined = !!outline && outline !== 'none';
    outlineByClass.set(key, outlined);
  }
  return outlined;
}

/** Every highlighted story card across both sections. */
export function highlightedCards(): HTMLElement[] {
  return [...storyCards('pending'), ...storyCards('done')].filter(isHighlighted);
}

/*
 * Queue controls by accessible name. Testing Library's role queries compute
 * names and visibility with getComputedStyle, which costs ~250 ms per query on
 * this tree in jsdom after every render, far too slow for 100-run properties.
 * These helpers read the same name sources directly: the icon-only buttons are
 * named by their icon's aria-label, the text buttons by their text. The unit
 * tests pin the real accessible names with getByRole.
 */
function buttonsIn(root: HTMLElement): HTMLButtonElement[] {
  return Array.from(root.querySelectorAll('button'));
}
const namedByIcon = (label: string) => (root: HTMLElement) =>
  buttonsIn(root).filter((b) => b.querySelector(`[aria-label="${label}"]`));
const namedByText = (text: string) => (root: HTMLElement) =>
  buttonsIn(root).filter((b) => b.textContent === text);

export const deleteButtons = namedByIcon('Delete story');
export const editButtons = namedByIcon('Edit story');
export const voteButtons = namedByText('Vote');
export const revoteButtons = namedByText('Re-Vote');

/** The "Export .pdf" button. */
export function exportPdfButton(): HTMLButtonElement | null {
  return buttonsIn(document.body).find((b) => b.textContent === 'Export .pdf') ?? null;
}
/** One table row of the export report, as rendered text. */
export interface ReportRow {
  number: string;
  title: string;
  points: string;
}
/** The export report's summary cards and table rows, parsed from its HTML. */
export function parseReport(html: string): { stats: Record<string, number>; rows: ReportRow[] } {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const text = (el: Element | null) => (el?.textContent ?? '').trim();
  const stats: Record<string, number> = {};
  doc.querySelectorAll('.statCard').forEach((card) => {
    stats[text(card.querySelector('.statLabel'))] = Number(text(card.querySelector('.statValue')));
  });
  const rows = Array.from(doc.querySelectorAll('tbody tr')).map((tr) => ({
    number: text(tr.querySelector('td.jira')),
    title: text(tr.querySelector('.titleText')),
    points: text(tr.querySelector('td.ptsCol')),
  }));
  return { stats, rows };
}

/* ---------------------------- vote panel ---------------------------- */

/** The voting deck toggle buttons (role button, aria-pressed). */
export function deckButtons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('button[id^="vote-"][aria-pressed]'));
}

/** The final points toggle buttons (role button, aria-pressed). */
export function finalChips(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('button[id^="final-"][aria-pressed]'));
}

/** A final points button is disabled through aria-disabled or the disabled attribute. */
export function isChipDisabled(chip: HTMLElement): boolean {
  return chip.getAttribute('aria-disabled') === 'true' || (chip as HTMLButtonElement).disabled === true;
}

/** Status cell text of every user row in the 'Connected users' table, in row order. */
export function userStatuses(): string[] {
  return userRows().map((row) => {
    const cells = row.querySelectorAll('td');
    return cells.length ? (cells[cells.length - 1].textContent ?? '') : '';
  });
}

/** The user rows of the 'Connected users' table (each named by its aria-label). */
export function userRows(): HTMLElement[] {
  const table = document.querySelector<HTMLElement>('table[aria-label="Connected users"]');
  return table ? Array.from(table.querySelectorAll<HTMLElement>('tr[aria-label]')) : [];
}

/** The emoji shown as selected in the 'Choose your emoji' Dropdown ('' when none). */
export function selectedEmoji(): string {
  const combo = document.querySelector('[role="combobox"][aria-label="Choose your emoji"]');
  const control = combo?.closest('.react-select__control');
  return control?.querySelector('.react-select__single-value')?.textContent ?? '';
}

/** The text of a section status pill (Chip ids modePill / votePill). */
export function pillText(id: 'modePill' | 'votePill'): string | null {
  const el = document.getElementById(id);
  return el ? el.textContent : null;
}

/* ---------------------------- activation ---------------------------- */

export type ActivationMethod = 'pointer' | 'Enter' | ' ';

// pointer-events checks call getComputedStyle up the tree on every pointer
// action, which is slow over Jetstream's emotion styles in jsdom; disabled
// controls are still skipped because they are real disabled buttons.
const user = userEvent.setup({ delay: null, pointerEventsCheck: PointerEventsCheckLevel.Never });

/**
 * Activate a control the way a user would: a pointer click, or Enter / Space
 * while it holds focus (the browser turns both into a click on a button).
 */
export async function activate(el: HTMLElement, method: ActivationMethod): Promise<void> {
  if (method === 'pointer') {
    await user.click(el);
    return;
  }
  act(() => el.focus());
  await user.keyboard(method === 'Enter' ? '{Enter}' : ' ');
}

/** Type a value into a text field, replacing what it held. */
export async function typeInto(el: HTMLElement, value: string): Promise<void> {
  await user.clear(el);
  if (value) await user.type(el, value);
}

export { user };
