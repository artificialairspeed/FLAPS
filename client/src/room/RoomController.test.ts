// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoomController, type RoomSocket } from './RoomController';
import type { RoomState, User } from './types';

type Handler = (...args: unknown[]) => void;

interface FakeSocket extends RoomSocket {
  sent: Array<{ event: string; payload: unknown; ack?: Handler }>;
  __trigger(event: string, ...args: unknown[]): void;
}

/** Same API as public/tests/app.unit.test.js createFakeSocket, plus ack capture. */
function createFakeSocket(): FakeSocket {
  const handlers: Record<string, Handler[]> = {};
  return {
    connected: false,
    sent: [],
    on(event: string, cb: Handler) {
      (handlers[event] ||= []).push(cb);
    },
    off(event: string) {
      delete handlers[event];
    },
    emit(event: string, payload: unknown, ack?: Handler) {
      this.sent.push({ event, payload, ack });
    },
    connect: vi.fn(),
    __trigger(event: string, ...args: unknown[]) {
      (handlers[event] || []).forEach((cb) => cb(...args));
    },
  };
}

let controller: RoomController | null = null;

function boot({
  path = '/',
  session = {},
  local = {},
}: { path?: string; session?: Record<string, string>; local?: Record<string, string> } = {}) {
  window.history.replaceState({}, '', path);
  sessionStorage.clear();
  localStorage.clear();
  Object.entries(session).forEach(([k, v]) => sessionStorage.setItem(k, v));
  Object.entries(local).forEach(([k, v]) => localStorage.setItem(k, v));
  const socket = createFakeSocket();
  controller = new RoomController({ socket });
  controller.start();
  return { socket, c: controller, snap: () => controller!.getSnapshot() };
}

function user(name: string, vote: string | null, extra: Partial<User> = {}): User {
  return { name, emoji: '', vote, isModerator: false, connected: true, ...extra };
}

function roomState(extra: Partial<RoomState> = {}): RoomState {
  return {
    roomId: 'ABC',
    deck: ['1', '2', '3', '5', '8', '?', '☕'],
    phase: 'voting',
    story: { number: 'FL-1', title: 'Story', finalPoints: null },
    storyQueue: [{ id: 's1', number: 'FL-1', title: 'Story', finalPoints: null }],
    activeStoryId: 's1',
    users: { me: user('Me', null) },
    youAreModerator: false,
    myId: 'me',
    mySocketId: 'sock',
    ...extra,
  };
}

function emits(socket: FakeSocket, event: string) {
  return socket.sent.filter((m) => m.event === event);
}

function toastMessages(c: RoomController) {
  return c.getSnapshot().toasts.map((t) => `${t.kind}:${t.message}`);
}

afterEach(() => {
  controller?.dispose();
  controller = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('bootstrap', () => {
  it('fresh landing shows Create gated by the name and hides main and footer', () => {
    const { c, snap } = boot();
    expect(snap().controls.create).toEqual({ visible: true, enabled: false, label: 'Create Room' });
    expect(snap().controls.join.visible).toBe(false);
    expect(snap().mainVisible).toBe(false);
    expect(snap().footerVisible).toBe(false);
    expect(snap().modePill).toEqual({ text: 'Not Connected', kind: '' });
    expect(snap().votePill).toEqual({ text: 'Waiting', kind: '' });
    c.setName('Ann');
    expect(snap().controls.create.enabled).toBe(true);
    c.setName('   ');
    expect(snap().controls.create.enabled).toBe(false);
  });

  it('prefills remembered defaults on a fresh landing', () => {
    const { snap } = boot({ local: { flaps_name: 'Ann', flaps_emoji: '🚀' } });
    expect(snap().name).toBe('Ann');
    expect(snap().emoji).toBe('🚀');
    expect(snap().controls.create.enabled).toBe(true);
  });

  it('fresh participant link clears the name, gates Join and requests focus', () => {
    vi.useFakeTimers();
    const { snap } = boot({ path: '/room/abc', local: { flaps_name: 'Ann' } });
    expect(snap().currentRoom).toBe('ABC');
    expect(snap().name).toBe('');
    expect(snap().controls.join).toEqual({ visible: true, enabled: false, label: 'Join' });
    expect(snap().controls.create.visible).toBe(false);
    expect(snap().focusNameRequested).toBe(false);
    vi.advanceTimersByTime(100);
    expect(snap().focusNameRequested).toBe(true);
  });

  it('resumes a stored participant session and rejoins on connect', () => {
    const { socket, snap } = boot({
      path: '/room/ABC',
      session: { flaps_joined_ABC: 'true', flaps_room_id: 'ABC', flaps_user_name: 'Bob', flaps_emoji: '🦊' },
    });
    expect(snap().controls.join).toEqual({ visible: true, enabled: false, label: 'Joined' });
    expect(snap().controls.name.visible).toBe(false);
    expect(snap().footerVisible).toBe(true);
    socket.connected = true;
    socket.__trigger('connect');
    const joins = emits(socket, 'room:join');
    expect(joins).toHaveLength(1);
    expect(joins[0].payload).toMatchObject({ roomId: 'ABC', name: 'Bob', emoji: '🦊', modKey: null });
    // getClientId caches the per-tab id in memory, so it survives boot()'s storage reset.
    expect((joins[0].payload as { clientId: string }).clientId).toMatch(/\S/);
  });

  it('facilitator deep link shows main and footer and auto-joins on connect', () => {
    const { socket, snap } = boot({ path: '/room/ABC?mod=key1', session: { flaps_user_name: 'Fran' } });
    expect(snap().mainVisible).toBe(true);
    expect(snap().footerVisible).toBe(true);
    expect(snap().controls.create).toEqual({ visible: true, enabled: false, label: 'Room Created' });
    socket.__trigger('connect');
    expect(emits(socket, 'room:join')[0].payload).toMatchObject({ roomId: 'ABC', name: 'Fran', modKey: 'key1' });
  });
});

describe('create flow', () => {
  it('requires a name', () => {
    const { socket, c } = boot();
    c.createRoom();
    expect(toastMessages(c)).toEqual(['error:Enter your name.']);
    expect(emits(socket, 'room:create')).toHaveLength(0);
  });

  it('emits room:create, then room:created replaces the URL and auto-joins', () => {
    const { socket, c, snap } = boot();
    c.setName(' Ann ');
    c.createRoom();
    expect(snap().controls.create.label).toBe('Creating…');
    expect(snap().createLoading).toBe(true);
    expect(emits(socket, 'room:create')[0].payload).toMatchObject({ name: 'Ann', emoji: '🙂' });
    expect(localStorage.getItem('flaps_name')).toBe('Ann');

    // A second click while creating emits nothing.
    c.createRoom();
    expect(emits(socket, 'room:create')).toHaveLength(1);

    socket.__trigger('room:created', { roomId: 'XYZ', modKey: 'mk' });
    expect(window.location.pathname).toBe('/room/XYZ');
    expect(window.location.search).toBe('?mod=mk');
    expect(snap().createLoading).toBe(false);
    expect(snap().controls.create).toEqual({ visible: true, enabled: false, label: 'Room Created' });
    expect(snap().modePill).toEqual({ text: 'Facilitator', kind: 'good' });
    expect(snap().shareVisible).toBe(true);
    expect(snap().mainVisible).toBe(true);
    expect(emits(socket, 'room:join')[0].payload).toMatchObject({ roomId: 'XYZ', name: 'Ann', modKey: 'mk' });
    expect(sessionStorage.getItem('flaps_joined_XYZ')).toBe('true');
  });

  it('ends the loading state after 5 s without a response', () => {
    vi.useFakeTimers();
    const { c, snap } = boot();
    c.setName('Ann');
    c.createRoom();
    vi.advanceTimersByTime(4999);
    expect(snap().createLoading).toBe(true);
    vi.advanceTimersByTime(1);
    expect(snap().createLoading).toBe(false);
  });
});

describe('join flow', () => {
  it('gates on the name and shows the guard toast', () => {
    const { socket, c, snap } = boot({ path: '/room/ABC' });
    c.join();
    expect(toastMessages(c)).toEqual(['error:Enter your name.']);
    expect(emits(socket, 'room:join')).toHaveLength(0);
    c.setName('Bo');
    expect(snap().controls.join.enabled).toBe(true);
  });

  it('submitEntry joins, disables the name and restores the entry after the timeout', () => {
    vi.useFakeTimers();
    const { socket, c, snap } = boot({ path: '/room/ABC' });
    c.setName('Bo');
    c.setEmoji('🐼');
    c.submitEntry();
    expect(emits(socket, 'room:join')[0].payload).toMatchObject({ roomId: 'ABC', name: 'Bo', emoji: '🐼', modKey: null });
    expect(snap().joinLoading).toBe(true);
    expect(snap().controls.name.enabled).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(snap().joinLoading).toBe(false);
    expect(snap().controls.join).toMatchObject({ visible: true, enabled: true });
    expect(snap().controls.name).toEqual({ visible: true, enabled: true });
  });

  it('room:state after join hides the entry and shows Joined', () => {
    const { socket, c, snap } = boot({ path: '/room/ABC' });
    c.setName('Bo');
    c.join();
    socket.__trigger('room:state', roomState());
    expect(snap().joinLoading).toBe(false);
    expect(snap().controls.join).toEqual({ visible: true, enabled: false, label: 'Joined' });
    expect(snap().controls.name.visible).toBe(false);
    expect(snap().mainVisible).toBe(true);
    expect(snap().footerVisible).toBe(true);
    expect(sessionStorage.getItem('flaps_user_name')).toBe('Bo');
  });
});

describe('room:state', () => {
  it('sets mode and vote pills', () => {
    const { socket, snap } = boot({ path: '/room/ABC' });
    socket.__trigger('room:state', roomState());
    expect(snap().modePill).toEqual({ text: 'Participant', kind: '' });
    expect(snap().votePill).toEqual({ text: 'Voting', kind: '' });
    socket.__trigger('room:state', roomState({ phase: 'revealed', youAreModerator: true }));
    expect(snap().modePill).toEqual({ text: 'Facilitator', kind: 'good' });
    expect(snap().votePill).toEqual({ text: 'Revealed', kind: 'warn' });
    expect(snap().roomState?.phase).toBe('revealed');
  });

  it('resets myVote when the server shows no vote for me', () => {
    const { socket, c, snap } = boot({ path: '/room/ABC' });
    socket.__trigger('room:state', roomState());
    c.vote('5');
    expect(snap().myVote).toBe('5');
    expect(emits(socket, 'vote:set')[0].payload).toEqual({ roomId: 'ABC', vote: '5' });
    socket.__trigger('room:state', roomState({ users: { me: user('Me', 'selected') } }));
    expect(snap().myVote).toBe('5');
    socket.__trigger('room:state', roomState());
    expect(snap().myVote).toBeNull();
  });

  it('leaves edit mode on every broadcast', () => {
    const { socket, c, snap } = boot({ path: '/room/ABC' });
    socket.__trigger('room:state', roomState({ youAreModerator: true }));
    c.startEdit('s1');
    expect(snap().editingStoryId).toBe('s1');
    expect(c.saveEdit('s1', 'FL-9', '  ')).toBe(false);
    expect(toastMessages(c)).toEqual(['error:Enter a Story Title.']);
    expect(c.saveEdit('s1', 'FL-9', ' New ')).toBe(true);
    expect(emits(socket, 'storyQueue:edit')[0].payload).toEqual({
      roomId: 'ABC',
      storyId: 's1',
      story: { number: 'FL-9', title: 'New' },
    });
    expect(snap().editingStoryId).toBe('s1');
    socket.__trigger('room:state', roomState({ youAreModerator: true }));
    expect(snap().editingStoryId).toBeNull();
  });
});

describe('connection', () => {
  it('a disconnect is quiet and the reconnect shows Reconnected for 2 s', () => {
    vi.useFakeTimers();
    const { socket, c, snap } = boot({ path: '/room/ABC' });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    socket.__trigger('room:state', roomState());
    socket.__trigger('disconnect', 'transport close');
    expect(snap().modePill).toEqual({ text: 'Disconnected', kind: 'warn' });
    expect(snap().toasts).toEqual([]);
    socket.__trigger('connect_error', new Error('x'));
    expect(snap().toasts).toEqual([]);
    socket.__trigger('connect');
    expect(snap().modePill).toEqual({ text: 'Reconnected', kind: 'good' });
    vi.advanceTimersByTime(2000);
    expect(snap().modePill).toEqual({ text: 'Participant', kind: '' });
    expect(toastMessages(c)).toEqual([]);
  });

  it('reconnect_failed while not joined toasts once, sets the banner flag, and room:state clears it', () => {
    const { socket, c, snap } = boot({
      path: '/room/ABC',
      session: { flaps_joined_ABC: 'true', flaps_room_id: 'ABC', flaps_user_name: 'Bob' },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    socket.__trigger('reconnect_failed');
    expect(toastMessages(c)).toEqual(['warn:Unable to rejoin. Please join manually.']);
    expect(snap().reconnectFailed).toBe(true);
    expect(sessionStorage.getItem('flaps_joined_ABC')).toBeNull();
    expect(snap().controls.join).toEqual({ visible: true, enabled: false, label: 'Join' });
    socket.__trigger('room:state', roomState());
    expect(snap().reconnectFailed).toBe(false);
  });

  it('reconnects on return to the foreground when disconnected', () => {
    const { socket } = boot({ path: '/room/ABC' });
    window.dispatchEvent(new Event('pageshow'));
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it('shows the server error message as a toast', () => {
    const { socket, c } = boot();
    socket.__trigger('error', { message: 'Room not found' });
    socket.__trigger('error', {});
    expect(toastMessages(c)).toEqual(['error:Room not found', 'error:An error occurred']);
  });
});

describe('finalize', () => {
  const revealed = (extra: Partial<RoomState> = {}) => roomState({ phase: 'revealed', youAreModerator: true, ...extra });

  it('does nothing unless a revealed, unfinalized active story is open to the facilitator', () => {
    const { socket, c, snap } = boot({ path: '/room/ABC?mod=k' });
    socket.connected = true;
    socket.__trigger('room:state', roomState({ youAreModerator: true }));
    c.finalize('5');
    socket.__trigger('room:state', revealed({ story: { number: '', title: 't', finalPoints: '3' } }));
    c.finalize('5');
    expect(emits(socket, 'storyQueue:finalize')).toHaveLength(0);
    expect(snap().selectedFinalPoint).toBeNull();
  });

  it('keeps the selection and toasts when disconnected, emits and resets when connected', () => {
    const { socket, c, snap } = boot({ path: '/room/ABC?mod=k' });
    socket.__trigger('room:state', revealed());
    c.finalize('5');
    expect(toastMessages(c)).toEqual(['error:Not connected to server']);
    expect(snap().selectedFinalPoint).toBe('5');
    socket.connected = true;
    c.finalize('8');
    expect(emits(socket, 'storyQueue:finalize')[0].payload).toEqual({ roomId: 'ABC', storyId: 's1', finalPoints: '8' });
    expect(snap().selectedFinalPoint).toBeNull();
  });

  it('resets a stale selection on the next voting broadcast', () => {
    const { socket, c, snap } = boot({ path: '/room/ABC?mod=k' });
    socket.__trigger('room:state', revealed());
    c.finalize('5');
    expect(snap().selectedFinalPoint).toBe('5');
    socket.__trigger('room:state', roomState({ youAreModerator: true }));
    expect(snap().selectedFinalPoint).toBeNull();
  });
});

describe('queue actions', () => {
  it('addStory guards and emits', () => {
    const { socket, c } = boot({ path: '/room/ABC?mod=k' });
    expect(c.addStory('FL-2', '  ')).toBe(false);
    expect(toastMessages(c)).toEqual(['error:Enter a Story Title to add to the queue.']);
    expect(c.addStory('', ' T ')).toBe(true);
    expect(emits(socket, 'storyQueue:add')[0].payload).toEqual({ roomId: 'ABC', story: { number: '', title: 'T' } });
  });

  it('removeStory emits immediately without confirmation', () => {
    const confirm = vi.spyOn(window, 'confirm');
    const { socket, c } = boot({ path: '/room/ABC?mod=k' });
    c.removeStory('s1');
    expect(emits(socket, 'storyQueue:remove')[0].payload).toEqual({ roomId: 'ABC', storyId: 's1' });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('requestRevote guards, emits with an ack and toasts a rejection', () => {
    const { socket, c } = boot({ path: '/room/ABC?mod=k' });
    c.requestRevote('  ');
    c.requestRevote('s1');
    expect(toastMessages(c)).toEqual([
      'error:Could not identify the story to re-vote',
      'error:Not connected to server',
    ]);
    socket.connected = true;
    c.requestRevote(' s1 ');
    const sent = emits(socket, 'storyQueue:revote');
    expect(sent).toHaveLength(1);
    expect(sent[0].payload).toEqual({ roomId: 'ABC', storyId: 's1' });
    sent[0].ack?.({ ok: false, reason: 'Story is not finalized' });
    sent[0].ack?.({ ok: false });
    sent[0].ack?.({ ok: true });
    expect(toastMessages(c).slice(2)).toEqual(['error:Story is not finalized', 'error:Re-vote failed']);
  });

  it('export warns on an empty queue', () => {
    const { socket, c } = boot({ path: '/room/ABC?mod=k' });
    socket.__trigger('room:state', roomState({ storyQueue: [] }));
    c.exportMarkdown();
    c.exportPdf();
    expect(toastMessages(c)).toEqual([
      'warn:No stories in the queue to export.',
      'warn:No stories in the queue to export.',
    ]);
  });

  it('exportPdf reports a blocked popup', () => {
    URL.createObjectURL = () => 'blob:report';
    URL.revokeObjectURL = () => {};
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { socket, c } = boot({ path: '/room/ABC?mod=k' });
    socket.__trigger('room:state', roomState());
    c.exportPdf();
    expect(toastMessages(c)).toEqual(['error:Popup blocked. Allow popups to open the report.']);
  });
});

describe('share and toasts', () => {
  it('copies the participant link and confirms', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { socket, c } = boot();
    c.setName('Ann');
    c.createRoom();
    socket.__trigger('room:created', { roomId: 'XYZ', modKey: 'mk' });
    await c.copyShareLink();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/room/XYZ`);
    expect(toastMessages(c)).toEqual(['success:✓ Link copied to clipboard!']);
  });

  it('removes a toast after 4.3 s or on dismiss', () => {
    vi.useFakeTimers();
    const { c, snap } = boot();
    c.createRoom();
    c.createRoom();
    expect(snap().toasts).toHaveLength(2);
    c.dismissToast(snap().toasts[0].id);
    expect(snap().toasts).toHaveLength(1);
    vi.advanceTimersByTime(4300);
    expect(snap().toasts).toHaveLength(0);
  });

  it('notifies subscribers with a new snapshot object', () => {
    const { c } = boot();
    const before = c.getSnapshot();
    const listener = vi.fn();
    const unsubscribe = c.subscribe(listener);
    c.setName('A');
    expect(listener).toHaveBeenCalled();
    expect(c.getSnapshot()).not.toBe(before);
    expect(c.getSnapshot()).toBe(c.getSnapshot());
    unsubscribe();
  });
});
