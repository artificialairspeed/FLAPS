/**
 * RoomController: the framework-agnostic port of public/app.js.
 *
 * Owns the socket, the session state machine, storage, timers and toasts, and
 * publishes an immutable snapshot for React (useSyncExternalStore via
 * RoomProvider/useRoom). The order of operations inside every handler and
 * action follows app.js, because several behaviors depend on it (for example
 * the CREATING render before the loading state, and the selectedFinalPoint
 * reset before rendering a room:state).
 *
 * DOM writes in app.js map onto snapshot fields:
 *  - render(controlConfig) -> `controls` (a render also overwrites the button
 *    text, so it ends any loading display: createLoading/joinLoading = false)
 *  - setLoading(btn, true/false) -> createLoading/joinLoading (false also
 *    re-enables the control, as btn.disabled = false did)
 *  - show/hide/setDisabled on name/join/emoji -> controls patches
 *  - main/footer style.display -> mainVisible/footerVisible
 *  - setPill -> modePill/votePill, setShareLinks -> shareVisible
 *  - showToast -> toasts
 */
import {
  STATES,
  EVENTS,
  deriveControls,
  createSessionMachine,
} from '../../../public/session-machine.js';
import {
  isJoinable,
  joinPayload,
  getClientId as getStableClientId,
  loadDefaults,
  saveDefaults,
} from '../../../public/session-identity.js';
import { normalizeStoryId } from '../../../public/story-revote.js';
import {
  buildExportHtml,
  buildExportMeta,
  buildMarkdown,
  downloadFile,
  exportFileBase,
  openReport,
  summarizeQueue,
} from '../export/exportQueue';
import { EMOJIS, RECONNECTION_TIMEOUT_MS, TOAST_SECONDS } from './constants';
import { canFinalize, isStoryFinalizedForChips } from './derive';
import type {
  ControlConfig,
  ControlState,
  Pill,
  PillKind,
  RoomState,
  Story,
  ToastItem,
  ToastKind,
} from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type SocketHandler = (...args: any[]) => void;

/** The subset of the Socket.IO client socket the controller uses. */
export interface RoomSocket {
  connected: boolean;
  on(event: string, listener: (...args: any[]) => void): unknown;
  off(event: string, listener?: (...args: any[]) => void): unknown;
  emit(event: string, ...args: any[]): unknown;
  connect?(): unknown;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface RoomSnapshot {
  controls: ControlConfig;
  createLoading: boolean;
  joinLoading: boolean;
  name: string;
  emoji: string;
  currentRoom: string | null;
  modKey: string | null;
  mainVisible: boolean;
  footerVisible: boolean;
  modePill: Pill;
  votePill: Pill;
  shareVisible: boolean;
  roomState: RoomState | null;
  myVote: string | null;
  selectedFinalPoint: string | null;
  editingStoryId: string | null;
  reconnectFailed: boolean;
  focusNameRequested: boolean;
  toasts: ToastItem[];
}

export interface RoomControllerOptions {
  socket: RoomSocket;
  win?: Window;
}

interface MachineCtx {
  role: string | null;
  hasRoomInUrl: boolean;
  hasModKey: boolean;
}

interface SessionMachine {
  getState: () => string;
  setContext: (patch: object) => void;
  dispatch: (event: string) => void;
}

type ControlKey = 'create' | 'name' | 'join' | 'emoji';

function copyControls(c: ControlConfig): ControlConfig {
  const copy: ControlConfig = {
    create: { ...c.create },
    name: { ...c.name },
    join: { ...c.join },
    emoji: { ...c.emoji },
  };
  if (c.moderatorControls !== undefined) copy.moderatorControls = c.moderatorControls;
  return copy;
}

function derive(state: string, ctx: MachineCtx): ControlConfig {
  return deriveControls(state, ctx) as ControlConfig;
}

export class RoomController {
  private readonly socket: RoomSocket;
  private readonly win: Window;
  private readonly machine: SessionMachine;

  // Mutable working state; `snapshot` is the published immutable copy.
  private s: RoomSnapshot;
  private snapshot: RoomSnapshot;
  private readonly listeners = new Set<() => void>();

  // app.js module globals that are not part of the snapshot.
  private joinButtonClicked = false;
  private roomCreated = false;
  private userJoined = false;
  private isReconnecting = false;
  private shareRoomId: string | null = null;

  private started = false;
  private nextToastId = 1;
  private readonly timers = new Set<number>();
  private readonly socketHandlers: Array<[string, SocketHandler]> = [];
  private readonly onVisibilityChange = () => {
    if (this.win.document.visibilityState === 'visible') {
      this.resumeSessionIfDisconnected();
    }
  };
  private readonly onPageShow = () => {
    this.resumeSessionIfDisconnected();
  };
  private readonly onPageHide = (event: PageTransitionEvent) => {
    // Backgrounded into bfcache (persisted) keeps the session for a seamless
    // resume; a genuine unload needs no client action (the server's
    // disconnect grace period handles intentional leaves).
    if (event && event.persisted) return;
  };

  constructor({ socket, win = window }: RoomControllerOptions) {
    this.socket = socket;
    this.win = win;

    // URL parse (app.js parseFromUrl).
    let currentRoom: string | null = null;
    const url = new URL(win.location.href);
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'room' && parts[1]) currentRoom = decodeURIComponent(parts[1]).toUpperCase();
    const modKey = url.searchParams.get('mod') ?? null;

    const initialCtx: MachineCtx = { role: modKey ? 'facilitator' : null, hasRoomInUrl: !!currentRoom, hasModKey: !!modKey };
    this.s = {
      controls: derive(STATES.INITIAL, initialCtx),
      createLoading: false,
      joinLoading: false,
      name: '',
      emoji: EMOJIS[0],
      currentRoom,
      modKey,
      mainVisible: false,
      footerVisible: false,
      modePill: { text: 'Not Connected', kind: '' },
      votePill: { text: 'Waiting', kind: '' },
      shareVisible: false,
      roomState: null,
      myVote: null,
      selectedFinalPoint: null,
      editingStoryId: null,
      reconnectFailed: false,
      focusNameRequested: false,
      toasts: [],
    };
    this.snapshot = { ...this.s };

    // Session state machine; creating it does not render.
    this.machine = createSessionMachine(STATES.INITIAL, initialCtx, (controls: object) =>
      this.render(controls as ControlConfig),
    ) as SessionMachine;
  }

  /* ---------- store API ---------- */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): RoomSnapshot => this.snapshot;

  private publish(): void {
    this.snapshot = { ...this.s };
    this.listeners.forEach((l) => l());
  }

  /* ---------- lifecycle ---------- */

  /** Runs the app.js load sequence and attaches socket and page listeners. */
  start(): void {
    if (this.started) return;
    this.started = true;

    this.prefillRememberedDefaults();
    // Resolve (minting if needed) the per-tab clientId once on load.
    this.getClientId();

    // Bootstrap: resume when a stored joined session exists, else fresh.
    const bootstrapEvent = this.hasStoredJoinedSession(this.s.currentRoom)
      ? EVENTS.BOOTSTRAP_RESUME
      : EVENTS.BOOTSTRAP_FRESH;
    this.machine.dispatch(bootstrapEvent);

    this.applyInitialRoleView();

    this.onSocket('connect', () => this.handleConnect());
    this.onSocket('connect_error', (err: unknown) => {
      // Diagnostics only; no toast per retry.
      console.error('[socket] connect_error', err);
    });
    this.onSocket('disconnect', (reason: unknown) => this.handleDisconnect(reason));
    this.onSocket('error', (payload?: { message?: string }) => {
      this.showToast(payload?.message || 'An error occurred', 'error');
    });
    this.onSocket('reconnect_failed', () => this.handleReconnectFailed());
    this.onSocket('room:created', (payload: { roomId: string; modKey: string }) => this.handleRoomCreated(payload));
    this.onSocket('room:state', (state: RoomState) => this.handleRoomState(state));

    this.win.document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.win.addEventListener('pageshow', this.onPageShow);
    this.win.addEventListener('pagehide', this.onPageHide);

    // Initial enabled state so a remembered name enables the entry action.
    this.syncEntryEnabledFromName();
    this.publish();
  }

  /** Detaches every listener and clears every pending timer. */
  dispose(): void {
    for (const [event, handler] of this.socketHandlers) {
      this.socket.off(event, handler);
    }
    this.socketHandlers.length = 0;
    this.win.document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.win.removeEventListener('pageshow', this.onPageShow);
    this.win.removeEventListener('pagehide', this.onPageHide);
    this.timers.forEach((t) => this.win.clearTimeout(t));
    this.timers.clear();
    this.started = false;
  }

  private onSocket(event: string, handler: SocketHandler): void {
    this.socketHandlers.push([event, handler]);
    this.socket.on(event, handler);
  }

  private later(fn: () => void, ms: number): void {
    const t = this.win.setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  /* ---------- DOM-equivalent helpers ---------- */

  /** The single create/join control renderer (session machine subscriber). */
  private render(controls: ControlConfig | null | undefined): void {
    if (!controls) return;
    this.s.controls = copyControls(controls);
    this.s.createLoading = false;
    this.s.joinLoading = false;
    this.publish();
  }

  private patchControl(key: ControlKey, patch: Partial<ControlState>): void {
    this.s.controls = { ...this.s.controls, [key]: { ...this.s.controls[key], ...patch } };
  }

  private setLoading(key: 'create' | 'join', loading: boolean): void {
    if (key === 'create') this.s.createLoading = loading;
    else this.s.joinLoading = loading;
    // btn.disabled = false when loading ends.
    if (!loading) this.patchControl(key, { enabled: true });
  }

  private setPill(which: 'modePill' | 'votePill', text: string, kind: PillKind = ''): void {
    this.s[which] = { text, kind };
  }

  private showToast(message: string, kind: ToastKind = 'error'): void {
    const id = this.nextToastId++;
    this.s.toasts = [...this.s.toasts, { id, message, kind }];
    this.publish();
    // app.js removes the toast element 4 s + 300 ms after showing it.
    this.later(() => this.dismissToast(id), TOAST_SECONDS * 1000 + 300);
  }

  private setShareLinks(roomId: string): void {
    this.shareRoomId = roomId;
    this.s.shareVisible = true;
  }

  private ctx(role: string | null, hasModKey = !!this.s.modKey): MachineCtx {
    return { role, hasRoomInUrl: !!this.s.currentRoom, hasModKey };
  }

  /* ---------- storage (app.js "Remember ..." sections) ---------- */

  private prefillRememberedDefaults(): void {
    const { name, emoji } = loadDefaults();
    let nameVal = name;
    let emojiVal = emoji;
    try {
      if (!nameVal) nameVal = this.win.sessionStorage.getItem('flaps_name') || '';
      if (!emojiVal) emojiVal = this.win.sessionStorage.getItem('flaps_emoji') || '';
    } catch {
      // storage unavailable
    }
    if (nameVal) this.s.name = nameVal;
    // A select only takes a value it offers; anything else selects nothing.
    if (emojiVal) this.s.emoji = EMOJIS.includes(emojiVal) ? emojiVal : '';
  }

  private saveName(name: string): void {
    saveDefaults(name, this.getSelectedEmoji());
    try {
      if (name) this.win.sessionStorage.setItem('flaps_name', name);
    } catch {
      // storage unavailable
    }
  }

  private saveEmoji(emoji: string): void {
    saveDefaults(this.s.name.trim(), emoji);
    try {
      this.win.sessionStorage.setItem('flaps_emoji', emoji ?? '');
    } catch {
      // storage unavailable
    }
  }

  private getSelectedEmoji(): string {
    return (this.s.emoji ?? '').trim();
  }

  private getStoredEmoji(): string {
    return this.getStoredValue('flaps_emoji', (val) => (typeof val === 'string' ? val : null)) || '';
  }

  private getClientId(): string {
    return getStableClientId();
  }

  private saveJoinedState(): void {
    try {
      if (this.s.currentRoom) {
        const roomIdToStore = this.s.currentRoom.trim();
        if (!roomIdToStore) {
          console.warn('Cannot save session state: invalid room ID');
          return;
        }
        this.win.sessionStorage.setItem('flaps_joined_' + roomIdToStore, 'true');
        this.win.sessionStorage.setItem('flaps_room_id', roomIdToStore);
        const userName = (this.s.name ?? '').trim();
        if (userName) {
          this.win.sessionStorage.setItem('flaps_user_name', userName);
        }
      }
    } catch (err) {
      console.warn('Failed to save session state:', err);
    }
  }

  private isAlreadyJoined(): boolean {
    try {
      if (this.s.currentRoom) {
        return this.win.sessionStorage.getItem('flaps_joined_' + this.s.currentRoom) === 'true';
      }
    } catch {
      // storage unavailable
    }
    return false;
  }

  /** Local storage first, then the legacy sessionStorage flag. */
  private hasStoredJoinedSession(room: string | null): boolean {
    if (!room) return false;
    const key = 'flaps_joined_' + room;
    try {
      if (this.win.localStorage.getItem(key) === 'true') return true;
    } catch {
      // storage unavailable
    }
    try {
      if (this.win.sessionStorage.getItem(key) === 'true') return true;
    } catch {
      // storage unavailable
    }
    return false;
  }

  private getStoredValue(key: string, validator: (val: string) => string | null = (val) => val): string | null {
    try {
      const value = this.win.sessionStorage.getItem(key);
      if (value && validator(value)) {
        return validator(value);
      }
    } catch (err) {
      console.warn(`Failed to retrieve stored ${key}:`, err);
    }
    return null;
  }

  private getStoredRoomId(): string | null {
    return this.getStoredValue('flaps_room_id', (val) => val || null);
  }

  private getStoredUserName(): string | null {
    return this.getStoredValue('flaps_user_name', (val) => {
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
      return null;
    });
  }

  private clearSessionData(): void {
    try {
      this.win.sessionStorage.removeItem('flaps_room_id');
      this.win.sessionStorage.removeItem('flaps_user_name');
      if (this.s.currentRoom) {
        this.win.sessionStorage.removeItem('flaps_joined_' + this.s.currentRoom);
      }
    } catch (err) {
      console.warn('Failed to clear session data:', err);
    }
  }

  private handleReconnectionFailure(): void {
    this.clearSessionData();
    this.joinButtonClicked = false;
    this.s.reconnectFailed = true;
    this.render(derive(STATES.INITIAL, this.ctx(null)));
    this.showToast('Unable to rejoin. Please join manually.', 'warn');
  }

  private setRoomCreatedButton(): void {
    this.patchControl('create', { enabled: false });
    this.s.controls = { ...this.s.controls, create: { ...this.s.controls.create, label: 'Room Created' } };
  }

  /* ---------- initial view ---------- */

  private applyInitialRoleView(): void {
    const hasRoomInUrl = !!this.s.currentRoom;
    const hasModKey = !!this.s.modKey;

    this.s.mainVisible = false;
    this.s.footerVisible = false;

    if (!hasRoomInUrl) {
      this.render(derive(STATES.INITIAL, { role: null, hasRoomInUrl: false, hasModKey: false }));
      return;
    }

    const alreadyJoined = this.isAlreadyJoined();
    if (alreadyJoined) {
      this.joinButtonClicked = true;
    }

    if (hasModKey) {
      this.s.mainVisible = true;
      this.s.footerVisible = true;
      this.roomCreated = true;
      this.userJoined = true;

      const ctx: MachineCtx = { role: 'facilitator', hasRoomInUrl: true, hasModKey: true };
      if (alreadyJoined) {
        this.render(derive(STATES.JOINED, ctx));
      } else {
        // Live create / fresh deep link: no single deriveControls state.
        this.render({
          create: { visible: true, enabled: false, label: 'Room Created' },
          name: { visible: true, enabled: true },
          join: { visible: true, enabled: true, label: this.s.controls.join.label },
          emoji: { visible: true, enabled: true },
        });
      }
    } else {
      // Participant link: participants enter their own name.
      if (!alreadyJoined) this.s.name = '';

      const ctx: MachineCtx = { role: alreadyJoined ? 'participant' : null, hasRoomInUrl: true, hasModKey: false };
      if (alreadyJoined) {
        this.s.footerVisible = true;
        this.render(derive(STATES.JOINED, ctx));
      } else {
        this.render(derive(STATES.INITIAL, ctx));
        this.later(() => {
          this.s.focusNameRequested = true;
          this.publish();
        }, 100);
      }
    }
  }

  /* ---------- reconnection ---------- */

  private handleParticipantReconnection(): void {
    const storedRoomId = this.getStoredRoomId();
    const storedUserName = this.getStoredUserName();
    const wasJoined = storedRoomId === this.s.currentRoom && this.isAlreadyJoined();

    if (!storedUserName || !wasJoined) {
      this.joinButtonClicked = false;
      this.render(derive(STATES.INITIAL, this.ctx(null, false)));
      return;
    }

    this.joinButtonClicked = true;
    this.render(derive(STATES.RESUMING, this.ctx('participant', false)));

    // No short timeout here: a background lapse must never force a manual
    // re-join; only reconnect_failed escalates.
    this.socket.emit('room:join', joinPayload({
      roomId: this.s.currentRoom,
      name: storedUserName,
      emoji: this.getStoredEmoji(),
      modKey: null,
    }));
  }

  private updateReconnectionStatus(): void {
    if (this.s.modePill.text !== 'Disconnected') {
      return;
    }
    this.setPill('modePill', 'Reconnected', 'good');
    this.later(() => {
      const last = this.s.roomState;
      if (last) {
        this.setPill('modePill', last.youAreModerator ? 'Facilitator' : 'Participant', last.youAreModerator ? 'good' : '');
        this.publish();
      }
    }, 2000);
  }

  private resumeSessionIfDisconnected(): void {
    if (this.s.currentRoom && this.socket && !this.socket.connected) {
      try {
        if (typeof this.socket.connect === 'function') {
          this.socket.connect();
        }
      } catch (err) {
        console.warn('Failed to trigger reconnect on foreground:', err);
      }
    }
  }

  /* ---------- socket handlers ---------- */

  private handleConnect(): void {
    if (this.machine.getState() === STATES.DISCONNECTED) {
      this.machine.dispatch(EVENTS.RECONNECT_ATTEMPT);
    }

    const { currentRoom, modKey } = this.s;
    if (currentRoom && modKey) {
      // Prefer the per-tab stored name over the shared remembered default.
      const nameVal = this.getStoredUserName() || (this.s.name ?? '').trim() || 'Facilitator';
      this.socket.emit('room:join', joinPayload({
        roomId: currentRoom,
        name: nameVal,
        emoji: this.getSelectedEmoji() || this.getStoredEmoji(),
        modKey,
      }));
    } else if (currentRoom) {
      this.handleParticipantReconnection();
    }

    this.isReconnecting = false;
    this.updateReconnectionStatus();
    this.publish();
  }

  private handleDisconnect(reason: unknown): void {
    console.warn('[socket] disconnected', reason);
    // Quiet: pill only, no toast.
    this.isReconnecting = true;
    this.setPill('modePill', 'Disconnected', 'warn');
    if (this.userJoined) this.machine.dispatch(EVENTS.SOCKET_DISCONNECT);
    this.publish();
  }

  private handleReconnectFailed(): void {
    console.warn('[socket] reconnection attempts exhausted');
    this.isReconnecting = false;
    if (!this.userJoined) {
      this.handleReconnectionFailure();
    }
    this.publish();
  }

  private handleRoomCreated({ roomId, modKey: createdModKey }: { roomId: string; modKey: string }): void {
    this.s.currentRoom = roomId;
    this.s.modKey = createdModKey;
    this.roomCreated = true;
    this.userJoined = true;
    this.machine.setContext({ role: 'facilitator' });
    this.machine.dispatch(EVENTS.ROOM_CREATED);
    this.saveJoinedState();
    saveDefaults((this.s.name ?? '').trim(), this.getSelectedEmoji());

    this.setLoading('create', false);

    this.s.mainVisible = true;
    this.s.footerVisible = true;

    this.setShareLinks(roomId);
    const newUrl = `/room/${encodeURIComponent(roomId)}?mod=${encodeURIComponent(createdModKey)}`;
    this.win.history.replaceState({}, '', newUrl);

    this.setPill('modePill', 'Facilitator', 'good');
    this.setRoomCreatedButton();

    // Auto-join the facilitator, defaulting the name only when left blank.
    const nameVal = (this.s.name ?? '').trim() || 'Facilitator';
    this.socket.emit('room:join', joinPayload({
      roomId: this.s.currentRoom,
      name: nameVal,
      emoji: this.getSelectedEmoji(),
      modKey: this.s.modKey,
    }));
    this.publish();
  }

  private updatePills(state: RoomState, modKey: string | null): void {
    this.setPill('modePill', state.youAreModerator ? 'Facilitator' : 'Participant', state.youAreModerator ? 'good' : '');
    this.setPill('votePill', state.phase === 'revealed' ? 'Revealed' : 'Voting', state.phase === 'revealed' ? 'warn' : '');
    if (state.youAreModerator && modKey) this.setShareLinks(state.roomId);
  }

  /** room:state confirms membership, so the entry controls go in-session. */
  private updateRoombar(state: RoomState): void {
    const role = state.youAreModerator ? 'facilitator' : 'participant';
    this.render(derive(STATES.JOINED, this.ctx(role)));
  }

  private handleRoomState(state: RoomState): void {
    this.s.roomState = state;

    this.machine.setContext({ role: state.youAreModerator ? 'facilitator' : 'participant' });
    this.machine.dispatch(EVENTS.ROOM_STATE);

    if (this.joinButtonClicked) {
      this.setLoading('join', false);
      this.patchControl('join', { enabled: false, visible: false });
      this.patchControl('name', { enabled: false, visible: false });
      this.patchControl('emoji', { visible: false });
    }

    if (!this.userJoined) {
      this.userJoined = true;
      this.saveJoinedState();
      saveDefaults((this.s.name ?? '').trim(), this.getSelectedEmoji());
      this.s.mainVisible = true;
      this.s.footerVisible = true;
    }

    this.updatePills(state, this.s.modKey);
    this.updateRoombar(state);

    // Votes cleared: deselect locally. Key by the stable id (myId), falling
    // back to mySocketId.
    if (state.phase === 'voting') {
      const myKey = state.myId ?? state.mySocketId;
      const myEntry = myKey && state.users && state.users[myKey];
      if (!myEntry || myEntry.vote === null) {
        this.s.myVote = null;
      }
    }

    // Must run before rendering so a stale selection never shows (Req 6.5).
    if (state.phase !== 'revealed' || !state.activeStoryId) {
      this.s.selectedFinalPoint = null;
    }

    // Rebuilding the queue exits inline edit mode; a successful state also
    // clears the reconnect-failed banner.
    this.s.editingStoryId = null;
    this.s.reconnectFailed = false;
    this.publish();
  }

  /* ---------- entry actions ---------- */

  /** Live gating of the pre-join entry action on the Name value. */
  private syncEntryEnabledFromName(): void {
    if (this.s.modKey) return;
    if (this.machine.getState() !== STATES.INITIAL) return;
    const joinable = isJoinable(this.s.name ?? '');
    const controls = derive(STATES.INITIAL, this.ctx(null, false));
    controls.create = { ...controls.create, enabled: joinable };
    controls.join = { ...controls.join, enabled: joinable };
    this.render(controls);
  }

  setName(value: string): void {
    this.s.name = value;
    this.syncEntryEnabledFromName();
    this.publish();
  }

  setEmoji(value: string): void {
    this.s.emoji = value;
    this.publish();
  }

  /** Enter in the name field: activate Create if active, else Join. */
  submitEntry(): void {
    const { controls, createLoading, joinLoading } = this.s;
    if (controls.create.visible && controls.create.enabled && !createLoading) {
      this.createRoom();
    } else if (controls.join.visible && controls.join.enabled && !joinLoading) {
      this.join();
    }
  }

  createRoom(): void {
    // Only from INITIAL: "Room Created" is a status indicator, not a second create.
    if (this.roomCreated || this.machine.getState() !== STATES.INITIAL) return;
    const rawName = this.s.name ?? '';
    if (!isJoinable(rawName)) return this.showToast('Enter your name.', 'error');
    const name = rawName.trim();
    this.saveName(name);
    const emoji = this.getSelectedEmoji();
    this.saveEmoji(emoji);
    this.machine.setContext({ role: 'facilitator' });
    this.machine.dispatch(EVENTS.CREATE_CLICK);
    this.setLoading('create', true);
    this.socket.emit('room:create', joinPayload({ name, emoji }));
    this.publish();

    this.later(() => {
      if (!this.roomCreated) {
        this.setLoading('create', false);
        this.publish();
      }
    }, 5000);
  }

  join(): void {
    const rawName = this.s.name ?? '';
    if (!isJoinable(rawName)) return this.showToast('Enter your name.', 'error');
    const name = rawName.trim();
    this.saveName(name);
    const emoji = this.getSelectedEmoji();
    this.saveEmoji(emoji);

    if (!this.s.currentRoom) return this.showToast('No room to join. Create a room first.', 'error');

    this.clearSessionData();

    this.joinButtonClicked = true;
    this.machine.dispatch(EVENTS.JOIN_CLICK);
    this.setLoading('join', true);
    this.patchControl('name', { enabled: false });

    this.socket.emit('room:join', joinPayload({ roomId: this.s.currentRoom, name, emoji, modKey: this.s.modKey }));
    this.publish();

    this.later(() => {
      if (this.joinButtonClicked && !this.userJoined) {
        this.setLoading('join', false);
        this.patchControl('name', { enabled: true, visible: true });
        this.patchControl('join', { visible: true });
        this.patchControl('emoji', { visible: true });
        this.joinButtonClicked = false;
        this.publish();
      }
    }, RECONNECTION_TIMEOUT_MS);
  }

  /* ---------- voting ---------- */

  vote(value: string): void {
    if (this.s.currentRoom) {
      this.s.myVote = value;
      this.socket.emit('vote:set', { roomId: this.s.currentRoom, vote: value });
      this.publish();
    }
  }

  reveal(): void {
    if (!this.s.currentRoom) return;
    this.s.myVote = null;
    this.socket.emit('vote:reveal', { roomId: this.s.currentRoom });
    this.publish();
  }

  clear(): void {
    this.s.myVote = null;
    if (this.s.currentRoom) this.socket.emit('vote:clear', { roomId: this.s.currentRoom });
    this.publish();
  }

  /** Select a final points chip and immediately finalize the active story. */
  finalize(value: string): void {
    const last = this.s.roomState;
    if (!canFinalize(last) || isStoryFinalizedForChips(last)) return;

    this.s.selectedFinalPoint = value;

    if (!this.s.currentRoom) return this.showToast('Join a room first', 'error');
    if (!last?.activeStoryId) return this.showToast('Set an active story first.', 'error');
    if (!this.socket || !this.socket.connected) return this.showToast('Not connected to server', 'error');

    this.socket.emit('storyQueue:finalize', {
      roomId: this.s.currentRoom,
      storyId: last.activeStoryId,
      finalPoints: this.s.selectedFinalPoint,
    });

    this.s.selectedFinalPoint = null;
    this.publish();
  }

  /* ---------- story queue ---------- */

  /** Returns true when the story was sent (the form then clears and refocuses). */
  addStory(number: string, title: string): boolean {
    if (!this.s.currentRoom) {
      this.showToast('Join a room first', 'error');
      return false;
    }
    const trimmed = (title ?? '').trim();
    if (!trimmed) {
      this.showToast('Enter a Story Title to add to the queue.', 'error');
      return false;
    }
    this.socket.emit('storyQueue:add', {
      roomId: this.s.currentRoom,
      story: {
        number: number || '',
        title: trimmed,
      },
    });
    return true;
  }

  startEdit(storyId: string): void {
    this.s.editingStoryId = storyId;
    this.publish();
  }

  cancelEdit(): void {
    this.s.editingStoryId = null;
    this.publish();
  }

  /** Sends the edit; the next room:state leaves edit mode. */
  saveEdit(storyId: string, number: string, title: string): boolean {
    const trimmed = (title ?? '').trim();
    if (!trimmed) {
      this.showToast('Enter a Story Title.', 'error');
      return false;
    }
    this.socket.emit('storyQueue:edit', {
      roomId: this.s.currentRoom,
      storyId,
      story: {
        number: number || '',
        title: trimmed,
      },
    });
    return true;
  }

  /** Immediate delete, no confirmation. */
  removeStory(storyId: string): void {
    this.socket.emit('storyQueue:remove', { roomId: this.s.currentRoom, storyId });
  }

  setActiveStory(storyId: string): void {
    this.socket.emit('storyQueue:setActive', { roomId: this.s.currentRoom, storyId });
  }

  /** Ask the server to reopen a finalized story; guards emit nothing. */
  requestRevote(storyId: unknown): void {
    const id = normalizeStoryId(storyId);
    if (!id) return this.showToast('Could not identify the story to re-vote', 'error');
    if (!this.s.currentRoom) return this.showToast('Join a room first', 'error');
    if (!this.socket || !this.socket.connected) return this.showToast('Not connected to server', 'error');

    this.socket.emit('storyQueue:revote', { roomId: this.s.currentRoom, storyId: id }, (res?: { ok?: boolean; reason?: string }) => {
      if (res && res.ok === false) this.showToast(res.reason || 'Re-vote failed', 'error');
    });
  }

  /* ---------- share and export ---------- */

  async copyShareLink(): Promise<void> {
    if (!this.shareRoomId) return;
    const participant = `${this.win.location.origin}/room/${encodeURIComponent(this.shareRoomId)}`;
    await this.copyToClipboard(participant);
    this.showToast('✓ Link copied to clipboard!', 'success');
  }

  private async copyToClipboard(text: string): Promise<void> {
    try {
      await this.win.navigator.clipboard.writeText(text);
      return;
    } catch {
      // Clipboard API failed, fall back to the legacy method.
    }
    const doc = this.win.document;
    const t = doc.createElement('textarea');
    t.value = text;
    t.setAttribute('readonly', '');
    t.style.position = 'fixed';
    t.style.opacity = '0';
    doc.body.appendChild(t);
    t.select();
    try {
      doc.execCommand('copy');
    } catch {
      // execCommand also failed; ignore.
    }
    t.remove();
  }

  private getQueueForExport(): Story[] {
    const queue = this.s.roomState?.storyQueue;
    return Array.isArray(queue) ? queue : [];
  }

  private exportRoomId(): string | null {
    return this.s.roomState?.roomId || this.s.currentRoom;
  }

  exportMarkdown(): void {
    const queue = this.getQueueForExport();
    if (!queue.length) return this.showToast('No stories in the queue to export.', 'warn');
    const meta = buildExportMeta(this.exportRoomId());
    const summary = summarizeQueue(queue);
    downloadFile(`${exportFileBase(this.exportRoomId())}.md`, buildMarkdown(queue, meta, summary), 'text/markdown;charset=utf-8');
    this.showToast('✓ Markdown exported', 'success');
  }

  exportPdf(): void {
    const queue = this.getQueueForExport();
    if (!queue.length) return this.showToast('No stories in the queue to export.', 'warn');
    const meta = buildExportMeta(this.exportRoomId());
    const summary = summarizeQueue(queue);
    const html = buildExportHtml(queue, meta, summary, this.win.location.origin);
    if (!openReport(html, this.win)) {
      return this.showToast('Popup blocked. Allow popups to open the report.', 'error');
    }
    this.showToast('✓ Report opened in a new tab', 'success');
  }

  /* ---------- toasts ---------- */

  dismissToast(id: number): void {
    const next = this.s.toasts.filter((t) => t.id !== id);
    if (next.length === this.s.toasts.length) return;
    this.s.toasts = next;
    this.publish();
  }
}
