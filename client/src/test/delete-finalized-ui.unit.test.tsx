// @vitest-environment jsdom
/**
 * Delete-on-finalized-card unit tests — CLIENT
 * Spec: clear-revote-finalized-story (Task 16.1)
 *
 * Two concrete examples, deliberately few, covering the things a generator
 * cannot phrase well:
 *
 *  - The finalized delete control's rendered shape, pinned literally: a
 *    `type="button"` button named "Delete story" (icon-only, the name comes from
 *    its trash icon), bound to its own story, and positioned between the final
 *    estimate chip and the Re-Vote control (Requirements 1.11, 1.12).
 *  - The absence of a global call: a spy on `window.confirm` is never invoked
 *    during an activation (Requirement 9.3).
 *
 * Harness: client/src/test/harness.tsx on a facilitator room URL, rendered with
 * `room:state` broadcasts through the fake socket.
 *
 * _Requirements: 1.11, 1.12, 9.3_
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { within } from '@testing-library/react';
import {
  activate,
  bootApp,
  cardText,
  clearToasts,
  createFakeSocket,
  deleteButtons,
  disposeAll,
  queueList,
  revoteButtons,
  storyCards,
  type FakeSocket,
} from './harness';
import type { RoomController } from '../room/RoomController';

const ROOM = 'DELUNIT';
const MOD_KEY = 'DELUNITKEY';
const DECK = ['0.5', '1', '2', '3', '5', '8', '13', '21', '?', '☕'];

/** The Story_Placeholder the server writes when no story is active. */
const STORY_PLACEHOLDER = { number: '', title: 'Add Story to Queue', finalPoints: null };

let fakeSocket: FakeSocket;
let controller: RoomController;

beforeEach(() => {
  fakeSocket = createFakeSocket({ connected: true });
  // Facilitator URL: ?mod= is what makes youAreModerator meaningful client-side.
  ({ controller } = bootApp({ path: `/room/${ROOM}?mod=${MOD_KEY}`, socket: fakeSocket }));
  // `room:created` is the client's own entry point for the stored room id.
  fakeSocket.__trigger('room:created', { roomId: ROOM, modKey: MOD_KEY });
  clearToasts(controller);
  fakeSocket.__reset();
});

afterEach(() => {
  disposeAll();
});

/* ------------------------------- helpers -------------------------------- */

const doneList = () => queueList('done')!;

/** A room:state payload with the shape the client expects. */
function roomState(overrides = {}) {
  return {
    roomId: ROOM,
    myId: 'me',
    mySocketId: 'me',
    youAreModerator: true,
    phase: 'voting',
    deck: DECK,
    users: {},
    story: { ...STORY_PLACEHOLDER },
    storyQueue: [],
    activeStoryId: null,
    ...overrides,
  };
}

/** Render one finalized story for a facilitator and return its card. */
function renderFinalizedCardAsFacilitator(story: Partial<{ id: string; number: string; title: string; finalPoints: string }> = {}) {
  const entry = {
    id: 'story-final-1',
    number: 'JIRA-77',
    title: 'Login flow',
    finalPoints: '5',
    ...story,
  };

  fakeSocket.__trigger('room:state', roomState({ youAreModerator: true, storyQueue: [entry], activeStoryId: null }));

  const cards = storyCards('done');
  expect(cards).toHaveLength(1);
  return { card: cards[0], entry };
}

/** a precedes b in document order. */
const precedes = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

/* ------------------------------- 1.11, 1.12 ------------------------------- */

describe('finalized delete control: rendered attributes and position (Req 1.11, 1.12)', () => {
  it('renders exactly one enabled ❌ button named "Delete story", classed queueBtn + queueIconBtn, between the final pill and the Re-Vote control', () => {
    const { card, entry } = renderFinalizedCardAsFacilitator();

    const deleteBtns = deleteButtons(card);
    expect(deleteBtns.length).toBe(1); // exactly one (Req 1.11)

    const del = deleteBtns[0] as HTMLButtonElement;

    // Req 1.12 — element shape. The old ❌ text and queueBtn/queueIconBtn
    // classes are now a Jetstream DestructiveIconButton: icon only, no visible
    // text, named by its trash icon.
    expect(del.tagName).toBe('BUTTON');
    expect(del.type).toBe('button');
    expect(del.textContent).toBe('');
    expect(within(del).getByRole('img', { name: 'Delete story' })).toHaveAttribute('name', 'trash-01-line');

    // Enabled state (Req 1.11).
    expect(del.disabled).toBe(false);
    expect(del.hasAttribute('disabled')).toBe(false);

    // It carries the id of the story whose card it sits on.
    expect(del.id).toBe(`delete-${entry.id}`);

    // Req 1.11 — position: the action row reads [Final chip, Delete, Re-Vote].
    const revotes = revoteButtons(card);
    expect(revotes).toHaveLength(1);
    const revote = revotes[0];

    const chip = within(card).getByText(`Final ${entry.finalPoints}`);

    const buttons = within(card).getAllByRole('button');
    expect(buttons).toEqual([del, revote]);
    expect(precedes(chip, del)).toBe(true);
    expect(precedes(del, revote)).toBe(true);

    // The chip is not in the title block.
    expect(cardText(card)).toEqual({ number: entry.number, title: entry.title });

    // Formatted like the "Final" result: the chip reads "Final <points>".
    expect(chip.textContent).toBe(`Final ${String(entry.finalPoints)}`);
  });
});

/* ---------------------------------- 9.3 ---------------------------------- */

describe('finalized delete control: no confirmation prompt (Req 9.3)', () => {
  it('never calls window.confirm during an activation, and emits the single storyQueue:remove straight away', async () => {
    const { entry } = renderFinalizedCardAsFacilitator({ id: 'story-no-confirm' });

    const del = deleteButtons(doneList())[0] as HTMLButtonElement;
    expect(del).toBeTruthy();

    // Spy on every prompting global the click path could reach. The confirm
    // spy answers "yes": if the control ever did prompt, the emit below would
    // still happen and only the call count would betray it.
    const confirmSpy = vi.fn(() => true);
    const alertSpy = vi.fn();
    const promptSpy = vi.fn(() => '');
    const prev = {
      confirm: window.confirm,
      alert: window.alert,
      prompt: window.prompt,
    };
    window.confirm = confirmSpy;
    window.alert = alertSpy;
    window.prompt = promptSpy;

    try {
      fakeSocket.__reset();
      await activate(del, 'pointer');
    } finally {
      window.confirm = prev.confirm;
      window.alert = prev.alert;
      window.prompt = prev.prompt;
    }

    // Req 9.3 — no confirmation prompt, dialog, or further user action.
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(promptSpy).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();

    // The request went out on that single activation, with no ack required.
    const removes = fakeSocket.__of('storyQueue:remove');
    expect(removes.length).toBe(1);
    expect(removes[0].payload).toEqual({ roomId: ROOM, storyId: entry.id });
    expect(removes[0].hasAck).toBe(false);

    // The control stays enabled and the card is still rendered: the client waits
    // for the next room:state rather than removing it locally.
    expect(del.disabled).toBe(false);
    expect(deleteButtons(doneList()).length).toBe(1);
  });
});
