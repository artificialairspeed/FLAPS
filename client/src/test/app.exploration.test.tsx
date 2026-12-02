// @vitest-environment jsdom
/**
 * Bug Condition Exploration Tests (Property 1) — CLIENT
 * Spec: session-persistence-on-tab-inactive
 *
 * Encodes the CLIENT half of Property 1 (Seamless Session Persistence on
 * Return). Originally written before the fix to confirm the client-side root
 * causes; it now guards against their return:
 *   - A hard RECONNECTION_TIMEOUT_MS (5s) timer calling
 *     handleReconnectionFailure, which clears session storage and forces a
 *     manual re-join (requiredManualRejoin must be FALSE on a background lapse).
 *   - connect_error / disconnect handlers toasting unconditionally, so a single
 *     transient lapse surfaces repeated connection toasts
 *     (repeatedConnectionErrorsShown must be FALSE).
 *
 * Harness: client/src/test/harness.tsx (React app + fake socket) on a
 * participant room URL with a prior joined session seeded.
 *
 * Validates: Requirements 1.2, 1.3
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootApp, createFakeSocket, disposeAll, toastMessages, type FakeSocket } from './harness';

const ROOM = 'PERSIST1';

let fakeSocket: FakeSocket;

function seedJoinedSession() {
  sessionStorage.setItem('flaps_room_id', ROOM);
  sessionStorage.setItem(`flaps_joined_${ROOM}`, 'true');
  sessionStorage.setItem('flaps_user_name', 'Ada');
}

/** A page load in the same tab: the joined-session seed is (re)applied first. */
function load() {
  seedJoinedSession();
  fakeSocket = createFakeSocket();
  bootApp({ path: `/room/${ROOM}`, socket: fakeSocket, keepStorage: true });
}

afterEach(() => {
  disposeAll();
});

describe('Property 1 (client): no repeated connection error notifications', () => {
  beforeEach(() => {
    load();
  });

  it('a single transient lapse must not surface repeated connection toasts (repeatedConnectionErrorsShown = false)', () => {
    // A single backgrounding-induced lapse typically emits several retry events.
    fakeSocket.connected = false;
    fakeSocket.__trigger('disconnect', 'transport close');
    fakeSocket.__trigger('connect_error', new Error('xhr poll error'));
    fakeSocket.__trigger('connect_error', new Error('xhr poll error'));
    fakeSocket.__trigger('connect_error', new Error('xhr poll error'));

    const messages = toastMessages();

    // At most one quiet notification for a transient, auto-recovering lapse.
    expect(messages.length).toBeLessThanOrEqual(1);
  });
});

describe('Property 1 (client): background lapse must not force a manual re-join', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Restore the joined-session seed (a prior test/failure may have cleared it).
    load();
    fakeSocket.__reset();
  });

  afterEach(() => {
    disposeAll();
    vi.useRealTimers();
  });

  it('handleReconnectionFailure is NOT invoked on a backgrounding disconnect (requiredManualRejoin = false)', () => {
    // Returning participant reconnects; the transport reports connect.
    fakeSocket.connected = true;
    fakeSocket.__trigger('connect');

    // The client re-emits room:join to resume (this part is desirable).
    expect(fakeSocket.sent.some((m) => m.event === 'room:join')).toBe(true);

    // Simulate the server taking slightly longer than the old hard 5s timeout
    // to confirm (exactly the backgrounded-socket case). No manual action taken.
    vi.advanceTimersByTime(6000);

    // The session is NOT torn down and no manual-rejoin toast appears.
    expect(sessionStorage.getItem('flaps_room_id')).toBe(ROOM);
    expect(toastMessages()).not.toContain('Unable to rejoin. Please join manually.');
  });
});
