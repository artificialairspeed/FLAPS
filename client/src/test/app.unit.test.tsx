// @vitest-environment jsdom
/**
 * Supporting Unit Tests (Task 4) — CLIENT
 * Spec: session-persistence-on-tab-inactive
 *
 * Focused unit tests for the client half of the fix, complementing the
 * exploration (Property 1) tests:
 *
 *   - The stable clientId is minted once and reused, and every reconnect
 *     re-emits room:join carrying that same clientId (Requirements 2.3, 2.4).
 *   - Transient disconnect / connect_error events do NOT produce repeated
 *     connection toasts, while a genuine, unrecoverable failure
 *     (reconnect_failed while not joined) DOES surface a single notification
 *     (Requirement 2.2).
 *
 * Harness: client/src/test/harness.tsx boots the React app on a participant
 * room URL with a prior joined session seeded, around a controllable fake
 * socket. Every test is a page load in the same tab, so sessionStorage (and
 * the minted clientId in it) carries over between tests, as it did when the
 * old suite loaded the vanilla client (app.js) once.
 *
 * Validates: Requirements 2.2, 2.3, 2.4
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bootApp, createFakeSocket, disposeAll, toastMessages, type FakeSocket } from './harness';

const ROOM = 'UNITCL1';

let fakeSocket: FakeSocket;

function roomJoinEmits() {
  return fakeSocket.__of('room:join');
}

beforeEach(() => {
  // A participant room URL (no ?mod=) with a prior joined session, so the
  // reconnection path re-emits room:join on connect. flaps_client_id is NOT
  // seeded: the client must mint it on load.
  fakeSocket = createFakeSocket();
  bootApp({
    path: `/room/${ROOM}`,
    session: {
      flaps_room_id: ROOM,
      [`flaps_joined_${ROOM}`]: 'true',
      flaps_user_name: 'Ada',
    },
    socket: fakeSocket,
    keepStorage: true,
  });
  fakeSocket.__reset();
});

afterEach(() => {
  disposeAll();
});

describe('client clientId: minted once, reused, and resent on reconnect (Req 2.3, 2.4)', () => {
  it('mints a stable clientId on load and persists it in sessionStorage', () => {
    const stored = sessionStorage.getItem('flaps_client_id');
    expect(typeof stored).toBe('string');
    expect(stored!.length).toBeGreaterThan(0);
  });

  it('re-emits room:join carrying the stored clientId on connect', () => {
    const stored = sessionStorage.getItem('flaps_client_id');

    fakeSocket.connected = true;
    fakeSocket.__trigger('connect');

    const joins = roomJoinEmits();
    expect(joins.length).toBeGreaterThanOrEqual(1);
    expect(joins[0].payload.clientId).toBe(stored);
  });

  it('reuses the same clientId across multiple reconnects (minted once)', () => {
    const stored = sessionStorage.getItem('flaps_client_id');

    fakeSocket.connected = true;
    fakeSocket.__trigger('connect');
    fakeSocket.__trigger('connect');

    const joins = roomJoinEmits();
    expect(joins.length).toBeGreaterThanOrEqual(2);
    const ids = joins.map((j) => j.payload.clientId);
    // Every reconnect resends the identical, stable clientId.
    for (const id of ids) {
      expect(id).toBe(stored);
    }
    // The stored value is unchanged after multiple connects (minted once).
    expect(sessionStorage.getItem('flaps_client_id')).toBe(stored);
  });
});

describe('client connection notifications: transient quiet, genuine failure loud (Req 2.2)', () => {
  it('a transient disconnect followed by repeated connect_error produces no toasts', () => {
    fakeSocket.connected = false;
    fakeSocket.__trigger('disconnect', 'transport close');
    fakeSocket.__trigger('connect_error', new Error('xhr poll error'));
    fakeSocket.__trigger('connect_error', new Error('xhr poll error'));
    fakeSocket.__trigger('connect_error', new Error('xhr poll error'));

    // Transient, auto-recovering lapses are conveyed only via the quiet pill,
    // never repeated toasts.
    expect(toastMessages()).toHaveLength(0);
  });

  it('a genuine, unrecoverable failure (reconnect_failed while not joined) surfaces a single toast', () => {
    // Recovery has genuinely failed and the user has not (re)joined.
    fakeSocket.__trigger('reconnect_failed');

    const messages = toastMessages();
    expect(messages).toContain('Unable to rejoin. Please join manually.');
    expect(messages).toHaveLength(1);
  });
});
