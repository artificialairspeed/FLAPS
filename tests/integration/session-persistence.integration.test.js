// @vitest-environment jsdom
/**
 * Integration Tests — Session Persistence on Tab Inactive
 * Spec: session-persistence-on-tab-inactive (Task 6)
 *
 * These tests exercise the full session-persistence flows end-to-end rather
 * than individual functions. They drive the exported server handlers with a
 * fake-socket harness (the established pattern in server.exploration.test.js)
 * to simulate join -> vote -> background disconnect -> (cross the grace
 * boundary with fake timers) -> return, and they drive the real React client
 * (client/src/test/harness.tsx) under jsdom to assert the connection pill /
 * toast visual feedback across a transient lapse.
 *
 * Covered scenarios (from design.md -> Testing Strategy -> Integration Tests):
 *  1. Participant: joins, votes, backgrounds past the heartbeat, returns within
 *     grace, resumes with vote + role intact and no error toasts.
 *  2. Facilitator: backgrounds and returns, retaining moderator controls and
 *     active-story state.
 *  3. Context/timing: user backgrounds past the grace window without returning
 *     and is removed; a later reconnect is treated as a fresh join.
 *  4. Visual feedback: the connection pill reflects Disconnected -> Reconnected
 *     without spamming toasts, and the main UI stays intact across the lapse.
 *
 * Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 3.2
 */

import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from 'vitest';
import { screen } from '@testing-library/react';

import {
  rooms,
  makeRoomState,
  handleRoomCreate,
  handleRoomJoin,
  handleVoteSet,
  handleStoryQueueSetActive,
  handleDisconnect,
  DISCONNECT_GRACE_MS,
} from '../../server.js';
import {
  bootApp,
  clearToasts,
  createFakeSocket,
  disposeAll,
  pillText,
  toastMessages,
} from '../../client/src/test/harness.tsx';

/**
 * Minimal fake Socket.IO server socket, matching the harness used across the
 * server test suite. Enough to drive the exported handlers: it records the
 * rooms it joined and any events emitted directly to it.
 */
function makeSocket(id, data = {}) {
  const emitted = [];
  return {
    id,
    data: { ...data },
    joinedRooms: new Set(),
    join(roomId) {
      this.joinedRooms.add(roomId);
    },
    leave(roomId) {
      this.joinedRooms.delete(roomId);
    },
    emit(event, payload) {
      emitted.push({ event, payload });
    },
    emitted,
  };
}

// ---------------------------------------------------------------------------
// Server-driven end-to-end flows (fake timers to cross the grace boundary)
// ---------------------------------------------------------------------------

describe('Integration (server): full disconnect/reconnect session flows', () => {
  beforeEach(() => {
    rooms.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    rooms.clear();
  });

  it('participant joins, votes, backgrounds past the heartbeat, returns within grace, and resumes with vote + role intact and no error toasts (2.1, 2.3, 2.4, 2.5, 2.2)', () => {
    const ROOM = 'INTEG1';
    const clientId = 'participant-client-1';

    // 1) Participant joins and casts a vote (active session).
    const sockA = makeSocket('sockA-1', { clientId });
    handleRoomJoin(sockA, { roomId: ROOM, name: 'Ada', clientId });
    handleVoteSet(sockA, { roomId: ROOM, vote: '5' });

    const room = rooms.get(ROOM);
    expect(room).toBeDefined();
    expect(room.users[clientId]).toBeDefined();
    expect(room.users[clientId].vote).toBe('5');
    expect(room.users[clientId].isModerator).toBe(false);

    // 2) Backgrounds the tab past the heartbeat -> disconnect fires.
    handleDisconnect(sockA);

    // Session is preserved through the lapse (not deleted immediately).
    expect(room.users[clientId]).toBeDefined();
    expect(room.users[clientId].connected).toBe(false);
    expect(room.users[clientId].vote).toBe('5');

    // 3) Time passes but stays WITHIN the grace window, then the user returns.
    vi.advanceTimersByTime(DISCONNECT_GRACE_MS - 5000); // just short of the window
    const sockB = makeSocket('sockB-1', { clientId });
    handleRoomJoin(sockB, { roomId: ROOM, name: 'Ada', clientId });

    // 4) Resumed: same single user, vote + participant role intact, connected.
    expect(Object.keys(room.users).length).toBe(1);
    const resumed = room.users[clientId];
    expect(resumed).toBeDefined();
    expect(resumed.vote).toBe('5');
    expect(resumed.isModerator).toBe(false);
    expect(resumed.connected).toBe(true);

    // Stable identity is reported back to the returning client.
    const state = makeRoomState(room, sockB);
    expect(state.myId).toBe(clientId);
    expect(state.youAreModerator).toBe(false);

    // No error toasts: the returning socket never received an 'error' event.
    expect(sockB.emitted.some((m) => m.event === 'error')).toBe(false);

    // The grace timer must have been cancelled by the resume: advancing well
    // past the original grace window must NOT delete the resumed user.
    vi.advanceTimersByTime(DISCONNECT_GRACE_MS + 5000);
    expect(room.users[clientId]).toBeDefined();
    expect(room.users[clientId].vote).toBe('5');
  });

  it('facilitator backgrounds and returns, retaining moderator controls and active-story state (2.3, 2.4, 2.5)', () => {
    const ROOM = 'INTEG2';
    const clientId = 'facilitator-client-1';

    // 1) Facilitator creates the room (becomes moderator).
    const creator = makeSocket('creator-1', { clientId });
    handleRoomCreate(creator, { desiredRoomId: ROOM, name: 'Mod', clientId });

    const room = rooms.get(ROOM);
    expect(room).toBeDefined();
    const modKey = room.moderatorKey;
    expect(room.users[clientId].isModerator).toBe(true);

    // 2) Facilitator sets an active story.
    const storyId = 'story-abc';
    room.storyQueue.push({
      id: storyId,
      number: 'JIRA-1',
      title: 'Login flow',
      finalPoints: null,
    });
    handleStoryQueueSetActive(creator, { roomId: ROOM, storyId });
    expect(room.activeStoryId).toBe(storyId);

    // 3) Backgrounds -> disconnect, then returns within grace.
    handleDisconnect(creator);
    expect(room.users[clientId].connected).toBe(false);

    vi.advanceTimersByTime(30000); // 30s < 45s grace
    const back = makeSocket('creator-2', { clientId, modKey });
    handleRoomJoin(back, { roomId: ROOM, name: 'Mod', modKey, clientId });

    // 4) Moderator controls + active-story state retained.
    expect(Object.keys(room.users).length).toBe(1);
    expect(room.users[clientId].isModerator).toBe(true);
    expect(room.users[clientId].connected).toBe(true);
    expect(room.activeStoryId).toBe(storyId);
    expect(room.story.title).toBe('Login flow');

    const state = makeRoomState(room, back);
    expect(state.youAreModerator).toBe(true);
    expect(state.activeStoryId).toBe(storyId);
    expect(state.myId).toBe(clientId);
    expect(back.emitted.some((m) => m.event === 'error')).toBe(false);
  });

  it('user backgrounds past the grace window without returning and is removed; a later reconnect is treated as a fresh join (3.2)', () => {
    const ROOM = 'INTEG3';
    const clientId = 'lapsed-client-1';

    // 1) Participant joins and votes.
    const sockA = makeSocket('lapse-a', { clientId });
    handleRoomJoin(sockA, { roomId: ROOM, name: 'Grace', clientId });
    handleVoteSet(sockA, { roomId: ROOM, vote: '8' });

    const room = rooms.get(ROOM);
    expect(room.users[clientId].vote).toBe('8');

    // 2) Backgrounds -> disconnect, and never returns within the grace window.
    handleDisconnect(sockA);
    expect(room.users[clientId]).toBeDefined();

    // 3) Cross the full grace boundary: the grace timer fires and removes them.
    vi.advanceTimersByTime(DISCONNECT_GRACE_MS + 15000); // past the window
    expect(room.users[clientId]).toBeUndefined();
    expect(Object.keys(room.users).length).toBe(0);

    // 4) A later reconnect under the same clientId is a fresh join: no prior
    //    vote, connected, and exactly one user.
    const sockB = makeSocket('lapse-b', { clientId });
    handleRoomJoin(sockB, { roomId: ROOM, name: 'Grace', clientId });

    expect(Object.keys(room.users).length).toBe(1);
    const fresh = room.users[clientId];
    expect(fresh).toBeDefined();
    expect(fresh.vote).toBeNull();
    expect(fresh.connected).toBe(true);
    expect(fresh.isModerator).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Client-driven visual feedback under jsdom (the real React client)
// ---------------------------------------------------------------------------

const CLIENT_ROOM = 'INTEGUI';

describe('Integration (client): connection pill visual feedback across a transient lapse', () => {
  let fakeSocket;
  let app;

  beforeEach(() => {
    // Land on a participant room URL (no ?mod=) with a prior joined session
    // seeded, so the client treats us as a returning participant on connect.
    fakeSocket = createFakeSocket();
    app = bootApp({
      path: `/room/${CLIENT_ROOM}`,
      session: {
        flaps_room_id: CLIENT_ROOM,
        [`flaps_joined_${CLIENT_ROOM}`]: 'true',
        flaps_user_name: 'Ada',
      },
      socket: fakeSocket,
    });

    // The server confirms the resumed membership. The React UI renders the
    // room board (and the mode pill inside it) once a room:state arrives; the
    // old markup kept a hidden pill in the page from the start.
    fakeSocket.connected = true;
    fakeSocket.__trigger('room:state', {
      roomId: CLIENT_ROOM,
      deck: ['1', '2', '3', '5', '8', '?', '☕'],
      phase: 'voting',
      story: { number: '', title: 'Add Story to Queue', finalPoints: null },
      storyQueue: [],
      activeStoryId: null,
      users: { ada: { name: 'Ada', emoji: '', vote: null, isModerator: false, connected: true } },
      youAreModerator: false,
      myId: 'ada',
      mySocketId: 'sock-ada',
    });
    clearToasts(app.controller);
  });

  afterEach(() => {
    disposeAll();
  });

  it('pill reflects Disconnected -> Reconnected without spamming toasts, and the main UI stays intact (2.2)', () => {
    const main = screen.getByRole('main');
    expect(pillText('modePill')).toBe('Participant');
    expect(main).toBeTruthy();

    // 1) A backgrounding-induced lapse: a single disconnect followed by several
    //    retry (connect_error) events. The pill should quietly report status
    //    and NO toasts should be spammed.
    fakeSocket.connected = false;
    fakeSocket.__trigger('disconnect', 'transport close');
    expect(pillText('modePill')).toBe('Disconnected');
    expect(toastMessages()).toHaveLength(0);

    fakeSocket.__trigger('connect_error', new Error('xhr poll error'));
    fakeSocket.__trigger('connect_error', new Error('xhr poll error'));
    fakeSocket.__trigger('connect_error', new Error('xhr poll error'));
    expect(toastMessages()).toHaveLength(0);

    // 2) Recovery: the transport reconnects. The pill flips
    //    Disconnected -> Reconnected, and still no toast is surfaced.
    fakeSocket.connected = true;
    fakeSocket.__trigger('connect');
    expect(pillText('modePill')).toBe('Reconnected');
    expect(toastMessages()).toHaveLength(0);

    // 3) The main UI stays intact across the lapse (not torn down).
    expect(screen.getByRole('main')).toBe(main);
    expect(screen.getByRole('heading', { level: 2, name: 'Story' })).toBeInTheDocument();
    expect(document.getElementById('modePill')).toBeTruthy();
  });
});
