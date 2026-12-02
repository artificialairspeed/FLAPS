// @vitest-environment jsdom
/**
 * Delete-on-finalized-card UI property tests — CLIENT
 * Spec: clear-revote-finalized-story (design.md "Correctness Properties")
 *
 * Covers Properties 23, 24, 25, 26, 33, 34, 35, 37 — one property-based test
 * each, 100 iterations each, per design.md "Property test rules".
 *
 * Harness: client/src/test/harness.tsx boots the React app on a facilitator
 * room URL around a recording fake socket, drives renders with
 * `room:state` broadcasts, activates controls the way a user would
 * (Testing Library user-event: pointer click, or Enter / Space with focus) and
 * asserts on the rendered DOM by role and accessible name. The fake socket
 * records every emitted event name, payload, and argument list, so single-emit
 * counts, payload deep-equality, ack presence, and event disjointness are all
 * directly assertable.
 *
 * Deliberate deviations, recorded because they affect how the properties read:
 *
 *  1. Generators are defined locally rather than imported from
 *     public/tests/story-revote.pbt.test.js (importing a test file would collect
 *     its suite a second time). Only the pure `isFinalizedValue` predicate is
 *     imported, from the production module public/story-revote.js.
 *  2. The export path (Property 35) is driven through the real "Export .md"
 *     control and observed by capturing the Blob handed to
 *     URL.createObjectURL inside `downloadFile`.
 *  3. Property 25 reads the *stored* room id and active story id through the
 *     final points control, which emits
 *     `{ roomId: <stored room id>, storyId: <stored active story id> }`.
 *  4. Property 37's "renders no story card": the React UI does not render the
 *     two queue sections at all for an empty queue (the old markup hid them),
 *     so the claim is "no section list and no story card in the document".
 *  5. "Propagated activation" is observed as a click reaching the document
 *     (the story card's own click handling sits between the control and the
 *     document) plus an unchanged card highlight.
 *  6. Property 34 seeds the final points selection with the socket
 *     disconnected (as revote-ui Property 16 does): the React controller clears
 *     the selection as soon as the finalize request is sent, so only a guarded
 *     click leaves a selection really set going into the delete broadcast.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import fc from 'fast-check';
import { isFinalizedValue } from '../../../public/story-revote.js';
import type { RoomController } from '../room/RoomController';
import {
  activate,
  bootApp,
  cardText,
  clearToasts,
  createFakeSocket,
  deckButtons,
  deleteButtons,
  disposeAll,
  exportButton,
  finalChips,
  highlightedCards,
  isChipDisabled,
  isHighlighted,
  queueCount,
  queueList,
  revoteButtons,
  storyCards,
  toastMessages,
  userStatuses,
  type ActivationMethod,
  type FakeSocket,
  type QueueSectionKind,
} from './harness';

/** Iterations every property in this file runs at (design.md "Property test rules"). */
const NUM_RUNS = 100;
/** Explicit per-property budget: full React renders are slower than the old DOM writes. */
const PBT_TIMEOUT = 120_000;

const ROOM = 'DELUI01';
const MOD_KEY = 'DELKEY';
const DECK = ['0.5', '1', '2', '3', '5', '8', '13', '21', '?', '☕'];
const FINALIZE_POINTS = ['1', '2', '3', '5', '8', '13'];
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('');

/** The Story_Placeholder the server writes when no story is active. */
const STORY_PLACEHOLDER = { number: '', title: 'Add Story to Queue', finalPoints: null };

interface Entry {
  id: string;
  number: string;
  title: string;
  finalPoints: string | null;
}

let fakeSocket: FakeSocket;
let controller: RoomController;

/** Captured export payloads: the Blobs handed to URL.createObjectURL. */
let capturedBlobs: Array<{ text: string; type: string }> = [];

beforeAll(() => {
  // Export observation: record the document handed to `new Blob([...])` inside
  // downloadFile, stub the object-URL calls jsdom does not implement, and keep
  // the anchor click inert so the download never reaches jsdom navigation.
  const NativeBlob = globalThis.Blob;
  class RecordingBlob extends NativeBlob {
    constructor(parts: BlobPart[] = [], options: BlobPropertyBag = {}) {
      super(parts, options);
      capturedBlobs.push({ text: parts.map((p) => String(p)).join(''), type: options?.type ?? '' });
    }
  }
  globalThis.Blob = RecordingBlob as typeof Blob;
  window.Blob = RecordingBlob as typeof Blob;
  URL.createObjectURL = () => 'blob:delete-finalized-ui';
  URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function noopClick() {};
});

beforeEach(() => {
  // Every property starts from: connected socket, stored room id === ROOM,
  // no toasts, empty emit log.
  fakeSocket = createFakeSocket({ connected: true });
  ({ controller } = bootApp({ path: `/room/${ROOM}?mod=${MOD_KEY}`, socket: fakeSocket }));
  setClientRoom(ROOM);
  clearToasts(controller);
  capturedBlobs = [];
  fakeSocket.__reset();
});

afterEach(() => {
  disposeAll();
});

/* ------------------------------- helpers -------------------------------- */

/**
 * Set the room id held in client state. `room:created` is the client's own
 * entry point for it, so this exercises no test-only seam.
 */
function setClientRoom(...args: [string | null | undefined] | []) {
  if (args.length === 0) fakeSocket.__trigger('room:created', {});
  else fakeSocket.__trigger('room:created', { roomId: args[0], modKey: MOD_KEY });
}

const clear = () => clearToasts(controller);

function broadcast(state: object) {
  fakeSocket.__trigger('room:state', state);
}

/** A room:state payload with the shape the client expects, overridable per test. */
function roomState(overrides: object = {}) {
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

const pendingList = () => queueList('pending');
const doneList = () => queueList('done');
const listHtml = (kind: QueueSectionKind) => queueList(kind)?.innerHTML ?? '';

/** The visible Jira number label of every story card in a section, in render order. */
function cardNumbers(kind: QueueSectionKind): string[] {
  return storyCards(kind).map((li) => cardText(li).number);
}

/** The Jira number label of every highlighted (active) card, both sections. */
function highlightedNumbers(): string[] {
  return highlightedCards().map((li) => cardText(li).number);
}

/** Count clicks that propagate past the story card up to the document. */
function countDocumentClicks() {
  let count = 0;
  const listener = () => {
    count += 1;
  };
  document.addEventListener('click', listener);
  return {
    get count() {
      return count;
    },
    stop() {
      document.removeEventListener('click', listener);
    },
  };
}

/* ------------------------------ generators ------------------------------- */

/** Story ids that survive a trim, so an id is never confused with a blank one. */
function storyIdArb() {
  return fc
    .array(fc.constantFrom(...ID_ALPHABET), { minLength: 1, maxLength: 8 })
    .map((chars) => chars.join(''));
}

/** 1–3 whitespace characters — a blank-but-truthy `finalPoints` (Req 1.10). */
function whitespaceArb() {
  return fc
    .array(fc.constantFrom(' ', '\t', '\n', '\u00a0'), { minLength: 1, maxLength: 3 })
    .map((chars) => chars.join(''));
}

/** A fixed-width, collision-free Jira label so a card is identifiable by text. */
function jiraLabel(index: number) {
  return `JIRA-${String(index).padStart(3, '0')}`;
}

/**
 * A queue of entries with distinct ids and distinct, fixed-width labels.
 * `finalPointsArb` decides which entries are finalized.
 */
function queueArb({
  minLength,
  maxLength,
  finalPointsArb,
}: {
  minLength: number;
  maxLength: number;
  finalPointsArb: fc.Arbitrary<string | null>;
}): fc.Arbitrary<Entry[]> {
  return fc
    .uniqueArray(storyIdArb(), { minLength, maxLength })
    .chain((ids) =>
      fc
        .array(finalPointsArb, { minLength: ids.length, maxLength: ids.length })
        .map((points) =>
          ids.map((id, i) => ({
            id,
            number: jiraLabel(i),
            title: `Story-${String(i).padStart(3, '0')}`,
            finalPoints: points[i],
          })),
        ),
    );
}

/** A queue whose every entry is finalized. */
function finalizedQueueArb(minLength: number, maxLength: number) {
  return queueArb({ minLength, maxLength, finalPointsArb: fc.constantFrom(...FINALIZE_POINTS) });
}

/**
 * A mixed queue guaranteed to hold at least one finalized entry and, when
 * `minPending` is 1, at least one pending entry.
 */
function mixedQueueArb({ minLength = 2, maxLength = 12, minPending = 1 } = {}) {
  return queueArb({
    minLength,
    maxLength,
    finalPointsArb: fc.oneof(
      { weight: 3, arbitrary: fc.constantFrom(...FINALIZE_POINTS) },
      { weight: 2, arbitrary: fc.constant(null) },
      { weight: 1, arbitrary: whitespaceArb() },
    ),
  }).filter(
    (queue) =>
      queue.some((s) => isFinalizedValue(s.finalPoints)) &&
      (minPending === 0 || queue.some((s) => !isFinalizedValue(s.finalPoints))),
  );
}

/**
 * Read the room id and active story id held in client state.
 *
 * Both are private to the controller. The final points control emits
 * `{ roomId: <stored room id>, storyId: <stored active story id> }` straight
 * from them, so activating an enabled segment is a read of them. Requires the
 * facilitator, `phase === 'revealed'`, a non-null `activeStoryId`, and
 * `story.finalPoints === null`.
 */
async function readStoredClientState(): Promise<{ roomId: unknown; activeStoryId: unknown } | null> {
  const chip = finalChips().find((c) => !isChipDisabled(c));
  if (!chip) return null;
  fakeSocket.__reset();
  await activate(chip, 'pointer');
  const emit = fakeSocket.__of('storyQueue:finalize')[0];
  fakeSocket.__reset();
  return emit ? { roomId: emit.payload.roomId, activeStoryId: emit.payload.storyId } : null;
}

/* ------------------------------ properties ------------------------------- */

// Feature: clear-revote-finalized-story, Property 23: Delete activation emits exactly one request per activation, for its own card only
describe('Property 23: Delete activation emits exactly one request per activation, for its own card only', () => {
  it(
    'emits one storyQueue:remove per activation for its own story id, ack-free, contained, and never disabled',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          finalizedQueueArb(2, 100),
          fc.nat(),
          fc.constantFrom<ActivationMethod>('pointer', 'Enter', ' '),
          fc.integer({ min: 1, max: 10 }),
          async (queue, offset, method, repeats) => {
            clear();
            broadcast(roomState({ storyQueue: queue, activeStoryId: null }));

            const buttons = deleteButtons(doneList()!) as HTMLButtonElement[];
            expect(buttons.length).toBe(queue.length);

            const index = offset % queue.length;
            const target = queue[index];
            const btn = buttons[index];
            expect(btn.id).toBe(`delete-${target.id}`);

            const li = storyCards('done')[index];
            const highlightedBefore = isHighlighted(li);
            const propagated = countDocumentClicks();

            fakeSocket.__reset();
            try {
              for (let i = 0; i < repeats; i += 1) {
                const before = fakeSocket.sent.length;
                await activate(btn, method);
                // Emitted within the activation: exactly one more event.
                expect(fakeSocket.sent.length).toBe(before + 1);
                expect(btn.disabled).toBe(false);
              }
            } finally {
              propagated.stop();
            }

            const emits = fakeSocket.sent;
            expect(emits.length).toBe(repeats);
            emits.forEach((m) => {
              expect(m.event).toBe('storyQueue:remove');
              expect(m.payload).toEqual({ roomId: ROOM, storyId: target.id });
              // No acknowledgement callback argument.
              expect(m.args.length).toBe(1);
              expect(m.hasAck).toBe(false);
            });

            expect(propagated.count).toBe(0);
            expect(isHighlighted(li)).toBe(highlightedBefore);
            expect(toastMessages()).toEqual([]);
            expect(btn.disabled).toBe(false);
            return true;
          },
        ),
        { numRuns: NUM_RUNS },
      );
    },
    PBT_TIMEOUT,
  );
});

// Feature: clear-revote-finalized-story, Property 24: The finalized delete control is the pending delete control
describe('Property 24: The finalized delete control is the pending delete control', () => {
  it(
    'emits an identical event name and payload from the finalized card and the pending card',
    async () => {
      const storyIdVariants = fc.oneof(
        storyIdArb(),
        fc.constant(''),
        whitespaceArb(),
        fc.constantFrom('故事-7', 'ストーリー', 'id-🚀-42', 'Ünïcödé'),
      );

      await fc.assert(
        fc.asyncProperty(
          storyIdVariants,
          fc.boolean(),
          fc.constantFrom('valid', 'empty', 'null', 'absent'),
          fc.constantFrom(...FINALIZE_POINTS),
          async (id, connected, roomVariant, points) => {
            // Same client state for both paths: same stored room id, same socket.
            if (roomVariant === 'valid') setClientRoom(ROOM);
            else if (roomVariant === 'empty') setClientRoom('');
            else if (roomVariant === 'null') setClientRoom(null);
            else setClientRoom();
            fakeSocket.connected = connected;

            // The same story id on a finalized entry and on a pending entry, so
            // both cards render in one pass under one client state.
            const queue = [
              { id, number: jiraLabel(0), title: 'Story-000', finalPoints: points },
              { id, number: jiraLabel(1), title: 'Story-001', finalPoints: null },
            ];
            broadcast(roomState({ storyQueue: queue, activeStoryId: null }));

            const finalizedBtn = deleteButtons(doneList()!)[0];
            const pendingBtn = deleteButtons(pendingList()!)[0];
            expect(finalizedBtn).toBeTruthy();
            expect(pendingBtn).toBeTruthy();

            clear();
            fakeSocket.__reset();
            await activate(finalizedBtn, 'pointer');
            const fromFinalized = fakeSocket.sent.slice();
            const toastsAfterFinalized = toastMessages();

            clear();
            fakeSocket.__reset();
            await activate(pendingBtn, 'pointer');
            const fromPending = fakeSocket.sent.slice();
            const toastsAfterPending = toastMessages();

            // One request each, no guard suppressing either path.
            expect(fromFinalized.length).toBe(1);
            expect(fromPending.length).toBe(1);

            // Deep-equal in event name and payload.
            expect(fromFinalized[0].event).toBe('storyQueue:remove');
            expect(fromFinalized[0].event).toBe(fromPending[0].event);
            expect(fromFinalized[0].payload).toEqual(fromPending[0].payload);
            expect(Object.keys(fromFinalized[0].payload).sort()).toEqual(['roomId', 'storyId']);

            // The story id passes through unchanged — no client-side validation.
            expect(fromFinalized[0].payload.storyId).toBe(id);
            expect(fromPending[0].payload.storyId).toBe(id);

            // No connectivity check, no room-id check, no ack, no toast either way.
            expect(fromFinalized[0].args.length).toBe(1);
            expect(fromPending[0].args.length).toBe(1);
            expect(toastsAfterFinalized).toEqual([]);
            expect(toastsAfterPending).toEqual([]);
            return true;
          },
        ),
        { numRuns: NUM_RUNS },
      );

      // Leave the shared client state as the other properties expect it.
      fakeSocket.connected = true;
      setClientRoom(ROOM);
    },
    PBT_TIMEOUT,
  );
});

// Feature: clear-revote-finalized-story, Property 25: Delete activation changes nothing on the client until the broadcast
describe('Property 25: Delete activation changes nothing on the client until the broadcast', () => {
  it(
    'leaves both rendered sections, the stored room id, and the stored active story id untouched',
    async () => {
      await fc.assert(
        fc.asyncProperty(mixedQueueArb({ minLength: 2, maxLength: 10 }), fc.nat(), async (queue, offset) => {
          const finalized = queue.filter((s) => isFinalizedValue(s.finalPoints));
          const target = finalized[offset % finalized.length];
          // phase 'revealed' with a non-null active story makes the final points
          // control live, which is how the stored ids are read.
          const active = queue[offset % queue.length];
          broadcast(
            roomState({
              phase: 'revealed',
              storyQueue: queue,
              activeStoryId: active.id,
              story: { number: active.number, title: active.title, finalPoints: null },
            }),
          );

          const storedBefore = await readStoredClientState();
          expect(storedBefore).not.toBeNull();
          const pendingBefore = listHtml('pending');
          const doneBefore = listHtml('done');
          const pendingCountBefore = queueCount('pending');
          const doneCountBefore = queueCount('done');
          const doneCardsBefore = cardNumbers('done').length;

          clear();
          const btn = deleteButtons(doneList()!).find((b) => b.id === `delete-${target.id}`) as HTMLButtonElement;
          expect(btn).toBeTruthy();
          await activate(btn, 'pointer');

          // Nothing rendered changed, and no card was optimistically removed.
          expect(listHtml('pending')).toBe(pendingBefore);
          expect(listHtml('done')).toBe(doneBefore);
          expect(queueCount('pending')).toBe(pendingCountBefore);
          expect(queueCount('done')).toBe(doneCountBefore);
          expect(cardNumbers('done').length).toBe(doneCardsBefore);
          expect(cardNumbers('done')).toContain(target.number);

          // Stored room id and active story id are unchanged.
          const storedAfter = await readStoredClientState();
          expect(storedAfter).toEqual(storedBefore);

          expect(toastMessages()).toEqual([]);
          expect(btn.disabled).toBe(false);
          return true;
        }),
        { numRuns: NUM_RUNS },
      );
    },
    PBT_TIMEOUT,
  );
});

// Feature: clear-revote-finalized-story, Property 26: The two finalized controls emit disjoint events
describe('Property 26: The two finalized controls emit disjoint events', () => {
  it(
    'delete emits only storyQueue:remove and Re-Vote emits only storyQueue:revote',
    async () => {
      await fc.assert(
        fc.asyncProperty(finalizedQueueArb(1, 12), fc.nat(), async (queue, offset) => {
          broadcast(roomState({ storyQueue: queue, activeStoryId: null }));

          const index = offset % queue.length;
          const target = queue[index];
          const delBtn = deleteButtons(doneList()!)[index];
          const revoteBtn = revoteButtons(doneList()!)[index];
          expect(delBtn.id).toBe(`delete-${target.id}`);
          expect(revoteBtn.id).toBe(`revote-${target.id}`);

          fakeSocket.__reset();
          await activate(delBtn, 'pointer');
          expect(fakeSocket.__of('storyQueue:remove').length).toBe(1);
          expect(fakeSocket.__of('storyQueue:revote').length).toBe(0);
          expect(fakeSocket.sent.length).toBe(1);
          expect(fakeSocket.sent[0].hasAck).toBe(false);

          fakeSocket.__reset();
          await activate(revoteBtn, 'pointer');
          expect(fakeSocket.__of('storyQueue:revote').length).toBe(1);
          expect(fakeSocket.__of('storyQueue:remove').length).toBe(0);
          expect(fakeSocket.sent.length).toBe(1);
          expect(fakeSocket.sent[0].payload).toEqual({ roomId: ROOM, storyId: target.id });
          expect(fakeSocket.sent[0].hasAck).toBe(true);
          return true;
        }),
        { numRuns: NUM_RUNS },
      );
    },
    PBT_TIMEOUT,
  );
});

// Feature: clear-revote-finalized-story, Property 33: A deleted story disappears from both sections and leaves the rest of the render alone
describe('Property 33: A deleted story disappears from both sections and leaves the rest of the render alone', () => {
  it(
    'drops the removed card from both sections and, for a non-active deletion, leaves Need Estimate identical',
    () => {
      fc.assert(
        fc.property(
          mixedQueueArb({ minLength: 2, maxLength: 12, minPending: 0 }),
          fc.nat(),
          fc.boolean(),
          fc.constantFrom('removedIsActive', 'otherIsActive', 'noneActive'),
          (queue, offset, youAreModerator, activeKind) => {
            const finalized = queue.filter((s) => isFinalizedValue(s.finalPoints));
            const removed = finalized[offset % finalized.length];
            const remaining = queue.filter((s) => s !== removed);
            expect(remaining.length).toBeGreaterThanOrEqual(1);

            const otherActive = remaining[offset % remaining.length];
            let activeStoryId: string | null = null;
            if (activeKind === 'removedIsActive') activeStoryId = removed.id;
            else if (activeKind === 'otherIsActive') activeStoryId = otherActive.id;

            const activeEntry = queue.find((s) => s.id === activeStoryId);
            broadcast(
              roomState({
                youAreModerator,
                storyQueue: queue,
                activeStoryId,
                story: activeEntry
                  ? { number: activeEntry.number, title: activeEntry.title, finalPoints: activeEntry.finalPoints }
                  : { ...STORY_PLACEHOLDER },
              }),
            );

            const pendingHtmlBefore = listHtml('pending');
            const pendingNumbersBefore = cardNumbers('pending');
            const pendingCountBefore = queueCount('pending');
            const highlightedBefore = highlightedNumbers();

            // The broadcast the server sends after the delete is applied.
            const removedWasActive = activeKind === 'removedIsActive';
            broadcast(
              roomState({
                youAreModerator,
                storyQueue: remaining,
                activeStoryId: removedWasActive ? null : activeStoryId,
                story: removedWasActive
                  ? { ...STORY_PLACEHOLDER }
                  : activeEntry
                    ? { number: activeEntry.number, title: activeEntry.title, finalPoints: activeEntry.finalPoints }
                    : { ...STORY_PLACEHOLDER },
              }),
            );

            // Asserted synchronously after the broadcast handler returned: no card
            // for the removed entry in either section, no user interaction, no reload.
            expect(cardNumbers('pending')).not.toContain(removed.number);
            expect(cardNumbers('done')).not.toContain(removed.number);
            expect(cardNumbers('pending').length + cardNumbers('done').length).toBe(remaining.length);

            if (!removedWasActive) {
              expect(cardNumbers('pending')).toEqual(pendingNumbersBefore);
              expect(listHtml('pending')).toBe(pendingHtmlBefore);
              expect(queueCount('pending')).toBe(pendingCountBefore);
              expect(highlightedNumbers()).toEqual(highlightedBefore);
            }
            return true;
          },
        ),
        { numRuns: NUM_RUNS },
      );
    },
    PBT_TIMEOUT,
  );
});

// Feature: clear-revote-finalized-story, Property 34: Deleting the active story reopens the voting controls with nothing selected
describe('Property 34: Deleting the active story reopens the voting controls with nothing selected', () => {
  it(
    'discards the stored deck and chip selections and reopens the voting controls with nothing selected',
    async () => {
      const deckArb = fc
        .subarray(DECK, { minLength: 3, maxLength: DECK.length })
        .filter((deck) => deck.some((v) => v !== '?' && v !== '☕'));

      await fc.assert(
        fc.asyncProperty(
          deckArb,
          fc.nat(),
          fc.nat(),
          mixedQueueArb({ minLength: 2, maxLength: 8, minPending: 1 }),
          async (deck, deckPick, chipPick, queue) => {
            const numericDeck = deck.filter((v) => v !== '?' && v !== '☕');
            const deckValue = deck[deckPick % deck.length];
            const chipValue = numericDeck[chipPick % numericDeck.length];

            // The active story is a pending entry, so voting is open on it.
            const active = queue.find((s) => !isFinalizedValue(s.finalPoints))!;
            const remaining = queue.filter((s) => s !== active);
            const me = { name: 'Me', emoji: '', isModerator: true, connected: true, vote: null as string | null };

            const votingState = (vote: string | null) =>
              roomState({
                deck,
                phase: 'voting',
                storyQueue: queue,
                activeStoryId: active.id,
                story: { number: active.number, title: active.title, finalPoints: null },
                users: { me: { ...me, vote } },
              });

            // 1) Seed a locally stored deck-card selection by voting.
            fakeSocket.connected = true;
            broadcast(votingState(null));
            await activate(deckButtons()[deckPick % deck.length], 'pointer');
            broadcast(votingState('selected'));
            expect(deckButtons()[deckPick % deck.length]).toHaveAttribute('aria-pressed', 'true');

            // 2) Seed a locally stored final-points selection (see deviation 6).
            broadcast(
              roomState({
                deck,
                phase: 'revealed',
                storyQueue: queue,
                activeStoryId: active.id,
                story: { number: active.number, title: active.title, finalPoints: null },
                users: { me: { ...me, vote: deckValue } },
              }),
            );
            const chip = finalChips()[chipPick % numericDeck.length];
            expect(chip.textContent).toBe(chipValue);
            expect(isChipDisabled(chip)).toBe(false);
            fakeSocket.connected = false;
            await activate(chip, 'pointer');
            fakeSocket.connected = true;
            expect(finalChips().some((c) => c.getAttribute('aria-checked') === 'true')).toBe(true);
            clear();

            // 3) The broadcast that follows deleting the active story.
            broadcast(
              roomState({
                deck,
                phase: 'voting',
                storyQueue: remaining,
                activeStoryId: null,
                story: { ...STORY_PLACEHOLDER },
                users: { me: { ...me, vote: null } },
              }),
            );

            // No active-story highlight in either section.
            expect(highlightedNumbers()).toEqual([]);
            // No cast-vote indicator on any user entry.
            userStatuses().forEach((s) => {
              expect(s).toBe('—');
            });
            // Every voting deck card is rendered DISABLED, and none is selected.
            // Deleting the active story leaves `activeStoryId === null`, so there
            // is no story left to vote on and the deck is disabled. (Contrast with
            // the re-vote case, where the re-voted story BECOMES the active story
            // and the deck stays enabled. Do not "fix" this back to enabled.)
            // aria-pressed="false" proves the stored deck selection was discarded.
            expect(deckButtons().length).toBe(deck.length);
            deckButtons().forEach((b) => {
              expect(b.disabled).toBe(true);
              expect(b).toHaveAttribute('aria-pressed', 'false');
            });
            // No final-points segment is checked: the stored final-points
            // selection was discarded too.
            finalChips().forEach((c) => {
              expect(c.getAttribute('aria-checked')).toBe('false');
            });
            return true;
          },
        ),
        { numRuns: NUM_RUNS },
      );
    },
    PBT_TIMEOUT,
  );
});

// Feature: clear-revote-finalized-story, Property 35: Export after a delete omits the deleted story and totals the rest
describe('Property 35: Export after a delete omits the deleted story and totals the rest', () => {
  it(
    'omits the deleted entry and reports the sum of the remaining final points',
    async () => {
      await fc.assert(
        fc.asyncProperty(mixedQueueArb({ minLength: 2, maxLength: 10, minPending: 0 }), fc.nat(), async (queue, offset) => {
          const finalized = queue.filter((s) => isFinalizedValue(s.finalPoints));
          const removed = finalized[offset % finalized.length];
          const remaining = queue.filter((s) => s !== removed);

          broadcast(roomState({ storyQueue: queue, activeStoryId: null }));
          broadcast(roomState({ storyQueue: remaining, activeStoryId: null }));

          capturedBlobs = [];
          const mdBtn = exportButton('md')!;
          expect(mdBtn.disabled).toBe(false);
          await activate(mdBtn, 'pointer');

          expect(capturedBlobs.length).toBe(1);
          const text = capturedBlobs[0].text;

          // The deleted story appears nowhere in the export.
          expect(text).not.toContain(removed.number);
          expect(text).not.toContain(removed.title);

          // Every remaining story does, once each, and the row count matches.
          remaining.forEach((s) => {
            expect(text).toContain(s.number);
          });
          const rows = text.split('\n').filter((line) => /^\| \d+ \|/.test(line));
          expect(rows.length).toBe(remaining.length);

          // Points total: the sum over remaining entries with a non-blank,
          // numeric finalPoints, and 0 when there is none (Req 1.10, 11.4).
          const expectedTotal = remaining.reduce((sum, s) => {
            if (!isFinalizedValue(s.finalPoints)) return sum;
            const n = Number(s.finalPoints);
            return Number.isFinite(n) ? sum + n : sum;
          }, 0);
          const totalMatch = text.match(/\*\*Total Points:\*\*\s*([0-9.]+)/);
          expect(totalMatch).not.toBeNull();
          expect(Number(totalMatch![1])).toBe(expectedTotal);
          expect(text).toContain(`**Stories:** ${remaining.length}`);
          return true;
        }),
        { numRuns: NUM_RUNS },
      );
    },
    PBT_TIMEOUT,
  );
});

// Feature: clear-revote-finalized-story, Property 37: Deleting the last entry renders the empty-queue placeholder
describe('Property 37: Deleting the last entry renders the empty-queue placeholder', () => {
  it(
    'shows the whole-queue placeholder, hides both sections, and renders no story card',
    () => {
      fc.assert(
        fc.property(finalizedQueueArb(1, 1), fc.boolean(), fc.boolean(), (queue, youAreModerator, wasActive) => {
          const only = queue[0];
          broadcast(
            roomState({
              youAreModerator,
              storyQueue: queue,
              activeStoryId: wasActive ? only.id : null,
              story: wasActive
                ? { number: only.number, title: only.title, finalPoints: only.finalPoints }
                : { ...STORY_PLACEHOLDER },
            }),
          );
          expect(cardNumbers('done')).toEqual([only.number]);
          expect(screen.queryByText('Add A Story')).toBeNull();

          // The broadcast after the last entry is deleted.
          broadcast(
            roomState({
              youAreModerator,
              storyQueue: [],
              activeStoryId: null,
              story: { ...STORY_PLACEHOLDER },
            }),
          );

          expect(screen.getByText('Add A Story')).toBeInTheDocument();
          expect(pendingList()).toBeNull();
          expect(doneList()).toBeNull();
          // No story card anywhere in the document (deviation 4).
          expect(document.querySelectorAll('[id^="story-"]').length).toBe(0);
          return true;
        }),
        { numRuns: NUM_RUNS },
      );
    },
    PBT_TIMEOUT,
  );
});

