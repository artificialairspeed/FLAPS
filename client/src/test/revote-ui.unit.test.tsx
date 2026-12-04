// @vitest-environment jsdom
/**
 * Re-vote unit tests — concrete examples and pinned strings
 * Spec: clear-revote-finalized-story (Tasks 10.1, 10.2, 10.3)
 *
 * Kept small and literal. The property suites carry the universal claims; the
 * three things below are the ones a generator would phrase badly:
 *
 *   10.1  The exact toast text each `requestRevote` guard produces, asserted
 *         verbatim once each, together with the absence of any Re_Vote_Request
 *         (Requirements 2.3, 2.4, 2.8).
 *   10.2  The five `REVOTE_REASONS` values, pinned character-for-character, with
 *         `NOT_MODERATOR` checked against the literal `handleStoryQueueSetActive`
 *         acks with in server.js (Requirements 3.12, 4.1 – 4.5).
 *   10.3  One synchronous smoke test of the post-re-vote broadcast: both queue
 *         sections, the voting deck, and the Finalize_Controls are populated by
 *         the time the handler returns, with no further user action and no timer
 *         needing to fire (Requirement 6.11).
 *
 * Harness: client/src/test/harness.tsx on a facilitator room URL. Nothing below
 * the socket boundary is mocked; every assertion is against DOM the production
 * render path built, or against the production module's own exports.
 *
 * server.js is read as TEXT rather than imported: importing it here is not
 * needed, and a regex over the source still fails if the literal drifts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REVOTE_REASONS } from '../../../public/story-revote.js';
import type { RoomController } from '../room/RoomController';
import {
  activate,
  bootApp,
  cardText,
  clearToasts,
  createFakeSocket,
  deckButtons,
  disposeAll,
  finalChips,
  finalChipText,
  queueCount,
  queueList,
  revoteButtons,
  storyCards,
  toastMessages,
  userStatuses,
  type BootedApp,
  type FakeSocket,
} from './harness';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ROOM = 'REVOTEU1';
const MOD_KEY = 'REVKEY';
const DECK = ['0.5', '1', '2', '3', '5', '8', '13', '21', '?', '☕'];
/** The deck values kept as finalize options. */
const NUMERIC_DECK = DECK.filter((v) => v !== '?' && v !== '☕');

let fakeSocket: FakeSocket;
let controller: RoomController;
let app: BootedApp;

beforeEach(() => {
  fakeSocket = createFakeSocket({ connected: true });
  app = bootApp({ path: `/room/${ROOM}?mod=${MOD_KEY}`, socket: fakeSocket });
  controller = app.controller;
  setClientRoom(ROOM);
  clearToasts(controller);
  fakeSocket.__reset();
});

afterEach(() => {
  disposeAll();
});

/* -------------------------------- helpers -------------------------------- */

/**
 * Set the room id held in client state. `room:created` is the client's own
 * entry point for it, so this uses no test-only seam.
 */
function setClientRoom(roomId: string | null) {
  fakeSocket.__trigger('room:created', { roomId, modKey: MOD_KEY });
}

function broadcast(state: object) {
  fakeSocket.__trigger('room:state', state);
}

/** A `room:state` payload in the shape `makeRoomState` produces. */
function roomState(overrides: object = {}) {
  return {
    roomId: ROOM,
    myId: 'me',
    mySocketId: 'me',
    youAreModerator: true,
    phase: 'voting',
    deck: [...DECK],
    users: {},
    story: { number: '', title: 'Add Story to Queue', finalPoints: null },
    storyQueue: [],
    activeStoryId: null,
    ...overrides,
  };
}

/** Render one finalized story and hand back its Re-Vote control. */
function renderFinalizedStory(storyId: string) {
  broadcast(
    roomState({
      storyQueue: [{ id: storyId, number: 'JIRA-001', title: 'Finalized story', finalPoints: '5' }],
      activeStoryId: null,
    }),
  );
  const buttons = within(queueList('done')!).getAllByRole('button', { name: /Re-Vote/ });
  expect(buttons).toHaveLength(1);
  return buttons[0];
}

/**
 * Assert exactly one toast, carrying `message` verbatim, and that the guard
 * emitted no Re_Vote_Request at all.
 */
function expectGuardedBy(message: string) {
  expect(toastMessages()).toEqual([message]);

  // Toasts render in Jetstream's ToastPortal: a polite status region portalled
  // to document.body, outside the app root.
  const container = document.querySelector('[data-testid="toast-container"]')!;
  expect(container.getAttribute('role')).toBe('status');
  expect(document.body.contains(container)).toBe(true);
  expect(app.view.container.contains(container)).toBe(false);

  expect(fakeSocket.__of('storyQueue:revote')).toHaveLength(0);
  expect(fakeSocket.sent).toEqual([]);
}

/* ------------------------------- Task 10.1 ------------------------------- */

describe('requestRevote guards: each toast string, asserted verbatim (Req 2.3, 2.4, 2.8)', () => {
  it('shows "Could not identify the story to re-vote" and emits nothing when the card carries a blank story id', async () => {
    // A finalized entry whose id normalizes to '' — the first guard in
    // requestRevote's id → room → connection order (Req 2.8).
    const btn = renderFinalizedStory('   ');
    expect(btn.id).toBe('revote-   ');

    clearToasts(controller);
    fakeSocket.__reset();
    await activate(btn, 'pointer');

    expectGuardedBy('Could not identify the story to re-vote');
  });

  it('shows "Join a room first" and emits nothing when no room id is held in client state', async () => {
    const btn = renderFinalizedStory('story-room-guard');

    setClientRoom(null); // no room id in client state (Req 2.4)
    clearToasts(controller);
    fakeSocket.__reset();
    await activate(btn, 'pointer');

    expectGuardedBy('Join a room first');
  });

  it('shows "Not connected to server" and emits nothing when the socket is disconnected', async () => {
    const btn = renderFinalizedStory('story-conn-guard');

    fakeSocket.connected = false; // socket disconnected (Req 2.3)
    clearToasts(controller);
    fakeSocket.__reset();
    await activate(btn, 'pointer');

    expectGuardedBy('Not connected to server');
  });
});

/* ------------------------------- Task 10.2 ------------------------------- */

describe('REVOTE_REASONS: the five rejection strings, pinned (Req 3.12, 4.1 – 4.5)', () => {
  it('holds exactly the five expected values, character for character', () => {
    expect(REVOTE_REASONS.NO_ROOM).toBe('Room not found');
    expect(REVOTE_REASONS.NOT_MODERATOR).toBe('Not facilitator / moderator');
    expect(REVOTE_REASONS.NO_STORY).toBe('Story not found in queue');
    expect(REVOTE_REASONS.NOT_FINALIZED).toBe('Story is not finalized');
    expect(REVOTE_REASONS.NOT_APPLIED).toBe('Re-vote was not applied');

    // No sixth reason, and the table is frozen.
    expect(Object.keys(REVOTE_REASONS).sort()).toEqual([
      'NOT_APPLIED',
      'NOT_FINALIZED',
      'NOT_MODERATOR',
      'NO_ROOM',
      'NO_STORY',
    ]);
    expect(Object.isFrozen(REVOTE_REASONS)).toBe(true);
  });

  it('keeps NOT_MODERATOR character-identical to the string handleStoryQueueSetActive acks with', () => {
    // A re-vote rejection must read exactly like its sibling
    // storyQueue:setActive rejection. server.js is read as source text.
    const source = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'server.js'), 'utf-8');
    const setActive = source.slice(source.indexOf('function handleStoryQueueSetActive'));
    expect(setActive.startsWith('function handleStoryQueueSetActive')).toBe(true);

    const match = /!requireModerator\([\s\S]*?reason:\s*"([^"]*)"/.exec(setActive);
    expect(match).not.toBeNull();
    expect(match![1]).toBe('Not facilitator / moderator');
    expect(REVOTE_REASONS.NOT_MODERATOR).toBe(match![1]);
  });
});

/* ------------------------------- Task 10.3 ------------------------------- */

describe('post-re-vote render is complete when the broadcast handler returns (Req 6.11)', () => {
  it('populates both queue sections, the voting deck, and the finalize chips synchronously, with no user action and no timer', () => {
    const revoted = { id: 'story-revoted', number: 'JIRA-001', title: 'Re-voted story', finalPoints: null };
    const stillDone = { id: 'story-done', number: 'JIRA-002', title: 'Still finalized', finalPoints: '8' };
    const otherPending = { id: 'story-pending', number: 'JIRA-003', title: 'Not estimated yet', finalPoints: null };

    // The state the server broadcasts after applyRevote: the previously
    // finalized story now carries finalPoints null, is the active story, the
    // room is back in the voting phase, and every vote is cleared.
    const postRevote = roomState({
      phase: 'voting',
      storyQueue: [revoted, stillDone, otherPending],
      activeStoryId: revoted.id,
      story: { number: revoted.number, title: revoted.title, finalPoints: null },
      users: {
        me: { name: 'Me', emoji: '', isModerator: true, connected: true, vote: null },
        ada: { name: 'Ada', emoji: '', isModerator: false, connected: true, vote: null },
      },
    });

    // Fake timers make "no timer fires" observable: nothing below is advanced,
    // so every assertion holds on the synchronous return of the handler alone.
    vi.useFakeTimers();
    try {
      const startedAt = performance.now();
      broadcast(postRevote);
      const elapsed = performance.now() - startedAt;

      // Need Estimate: the re-voted story first (it is the active story),
      // then the remaining pending entry in queue order.
      const pendingCards = storyCards('pending');
      expect(pendingCards.map((li) => cardText(li).number)).toEqual([revoted.number, otherPending.number]);
      expect(queueCount('pending')).toBe('2');
      expect(finalChipText(pendingCards[0])).toBeNull();
      expect(revoteButtons(queueList('pending')!)).toHaveLength(0);

      // Estimate Done: the story that stayed finalized, with its chip and both
      // facilitator controls.
      const doneCards = storyCards('done');
      expect(doneCards.map((li) => cardText(li).number)).toEqual([stillDone.number]);
      expect(queueCount('done')).toBe('1');
      expect(finalChipText(doneCards[0])).toBe('Final 8');
      expect(revoteButtons(queueList('done')!)).toHaveLength(1);

      // Both sections are rendered; the whole-queue placeholder is not.
      expect(queueList('pending')).not.toBeNull();
      expect(queueList('done')).not.toBeNull();
      expect(screen.queryByText('Add A Story')).toBeNull();

      // Voting deck: one card per deck value, open for voting on the re-voted
      // story, with nothing selected.
      const cards = deckButtons();
      expect(cards).toHaveLength(DECK.length);
      cards.forEach((b) => {
        expect(b.disabled).toBe(false);
        expect(b).toHaveAttribute('aria-pressed', 'false');
      });

      // Finalize_Controls: one segment per numeric deck value, none selected.
      const chips = finalChips();
      expect(chips.map((c) => c.textContent)).toEqual(NUMERIC_DECK);
      chips.forEach((c) => {
        expect(c.getAttribute('aria-pressed')).toBe('false');
      });

      // No cast-vote indicator on any user entry, and no toast: the render
      // needed no further user action.
      expect(userStatuses()).toHaveLength(2);
      userStatuses().forEach((s) => {
        expect(s).toBe('—');
      });
      expect(toastMessages()).toEqual([]);

      // Well inside the 1000 ms budget, and no pending timer contributed.
      expect(elapsed).toBeLessThan(1000);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
