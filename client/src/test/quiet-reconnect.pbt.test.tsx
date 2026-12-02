// @vitest-environment jsdom
/**
 * Property-Based Tests — Quiet Reconnect Suppression (Property 12)
 * Spec: create-join-flow-overhaul  (Task 5.8)
 * Tag: Feature: create-join-flow-overhaul, Property 12
 *
 * Property 12: Repeated connection errors are suppressed during a transient lapse.
 *
 *   For any sequence of `connect_error`/`disconnect` events occurring while the
 *   Session_State is DISCONNECTED or RESUMING, no error toast is surfaced and
 *   the quiet status indicator (the mode pill) is set at most once — and only
 *   ever to "Disconnected".
 *
 * Validates: Requirements 8.4
 *
 * Approach (jsdom, exercising the REAL client handlers):
 *   Boot the React client (client/src/test/harness.tsx) on a participant room
 *   URL, join through the UI (type a name, press Join), drive it into JOINED via
 *   the real server `handleRoomJoin` + `makeRoomState` round-trip, then fire
 *   arbitrary-length sequences of `connect_error`/`disconnect` transport events
 *   at the real socket handlers with fast-check.
 *
 *   The client's notification policy:
 *     - `disconnect`       -> sets the mode pill to a single quiet "Disconnected"
 *                             status; never toasts.
 *     - `connect_error`    -> logs to console only; never toasts.
 *     - `reconnect_failed` -> the ONLY escalation to a toast (not exercised here).
 *
 *   Each fast-check case re-establishes JOINED (via a fresh `room:state`) so the
 *   sequence begins from a known in-session baseline, then asserts the policy.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import fc from 'fast-check';

import { rooms, makeRoomState, handleRoomJoin } from '../../../server.js';
import {
  activate,
  bootApp,
  clearToasts,
  createFakeSocket,
  disposeAll,
  pillText,
  toastMessages,
  typeInto,
  type FakeSocket,
} from './harness';
import type { RoomController } from '../room/RoomController';

const NUM_RUNS = 100;
/** Explicit per-property budget: full React renders are slower than the old DOM writes. */
const PBT_TIMEOUT = 120_000;
const ROOM = 'QUIET1';
const CLIENT_ID = 'quiet-c1';

/** A minimal fake Socket.IO *server* socket for the server-handler harness. */
function makeServerSocket(id: string, data: Record<string, unknown> = {}) {
  const emitted: Array<{ event: string; payload: unknown }> = [];
  return {
    id,
    data: { ...data },
    joinedRooms: new Set<string>(),
    join(roomId: string) {
      this.joinedRooms.add(roomId);
    },
    leave(roomId: string) {
      this.joinedRooms.delete(roomId);
    },
    emit(event: string, payload: unknown) {
      emitted.push({ event, payload });
    },
    emitted,
  };
}

let fakeSocket: FakeSocket;
let controller: RoomController;
let partSock: ReturnType<typeof makeServerSocket>;

const toastCount = () => toastMessages().length;

/** Push the real server's room state into the client's room:state handler. */
function pushRoomState() {
  fakeSocket.__trigger('room:state', makeRoomState(rooms.get(ROOM), partSock));
}

beforeEach(async () => {
  // Participant room URL (no ?mod=), fresh storage, controllable fake socket.
  fakeSocket = createFakeSocket();
  ({ controller } = bootApp({ path: `/room/${ROOM}`, socket: fakeSocket }));

  // Drive the client into JOINED as a participant, via the real server.
  rooms.clear();
  await typeInto(screen.getByLabelText('Your Name'), 'Bob');
  await activate(screen.getByRole('button', { name: 'Join' }), 'pointer');
  partSock = makeServerSocket('quiet-s1', { clientId: CLIENT_ID });
  handleRoomJoin(partSock, { roomId: ROOM, name: 'Bob', clientId: CLIENT_ID });
  pushRoomState();

  // Sanity: we are JOINED (in-session config) as a participant. The Join
  // button stays visible, relabelled to the "Joined" state.
  expect(screen.queryByLabelText('Your Name')).toBeNull();
  expect(screen.getByRole('button', { name: 'Joined' })).toBeInTheDocument();
  expect(pillText('modePill')).toBe('Participant');
});

afterEach(() => {
  disposeAll();
  rooms.clear();
});

/**
 * Fire a sequence of transport events at the real client handlers, tracking how
 * many DISTINCT values the mode pill (the quiet status indicator) is set to.
 */
function fireLapse(events: Array<'connect_error' | 'disconnect'>) {
  let prev = pillText('modePill');
  let statusChanges = 0;
  const statusValues = new Set<string | null>();

  for (const ev of events) {
    if (ev === 'disconnect') {
      fakeSocket.connected = false;
      fakeSocket.__trigger('disconnect', 'transport close');
    } else {
      fakeSocket.__trigger('connect_error', new Error('xhr poll error'));
    }
    const cur = pillText('modePill');
    if (cur !== prev) {
      statusChanges += 1;
      statusValues.add(cur);
      prev = cur;
    }
  }
  return { statusValues, statusChanges };
}

/** Generator: arbitrary-length sequences of transient transport events. */
const lapseSequenceArb = fc.array(fc.constantFrom<'connect_error' | 'disconnect'>('connect_error', 'disconnect'), {
  minLength: 0,
  maxLength: 12,
});

describe('Feature: create-join-flow-overhaul, Property 12 — quiet reconnect suppression', () => {
  // Core property: from an in-session (JOINED) baseline, any sequence of
  // connect_error/disconnect events surfaces no error toast and sets the quiet
  // status indicator at most once, only ever to "Disconnected".
  //
  // Validates: Requirements 8.4
  it(
    'suppresses repeated connection errors: no toast, pill set at most once to "Disconnected"',
    () => {
      fc.assert(
        fc.property(lapseSequenceArb, (events) => {
          // Re-establish a known JOINED baseline (pill -> "Participant").
          pushRoomState();
          clearToasts(controller);

          const { statusValues, statusChanges } = fireLapse(events);

          // (a) No error toast is surfaced for a purely transient lapse (Req 8.4).
          expect(toastCount()).toBe(0);

          // (b) The quiet status indicator is set at most once...
          expect(statusChanges).toBeLessThanOrEqual(1);

          // ...and only ever to "Disconnected".
          const sawDisconnect = events.includes('disconnect');
          if (sawDisconnect) {
            expect(statusChanges).toBe(1);
            expect([...statusValues]).toEqual(['Disconnected']);
          } else {
            // Only connect_error events never touch the status indicator at all.
            expect(statusChanges).toBe(0);
            expect(statusValues.size).toBe(0);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    },
    PBT_TIMEOUT,
  );

  // Focused example: a representative noisy lapse stays quiet — a single
  // "Disconnected" pill and zero toasts.
  it('a representative interleaved burst stays quiet (single "Disconnected", no toasts)', () => {
    pushRoomState();
    clearToasts(controller);

    const burst: Array<'connect_error' | 'disconnect'> = [
      'disconnect',
      'connect_error',
      'connect_error',
      'disconnect',
      'connect_error',
      'connect_error',
      'connect_error',
      'disconnect',
    ];
    const { statusValues, statusChanges } = fireLapse(burst);

    expect(toastCount()).toBe(0);
    expect(statusChanges).toBe(1);
    expect([...statusValues]).toEqual(['Disconnected']);
    expect(pillText('modePill')).toBe('Disconnected');
  });
});
