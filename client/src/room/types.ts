/**
 * Shapes shared by the room controller, derivations and UI.
 *
 * `RoomState` mirrors `makeRoomState` in server.js exactly; the rest describe
 * what the client derives from it.
 */

export type Phase = 'voting' | 'revealed';

export interface User {
  name: string;
  emoji: string;
  /** Before reveal the server sends 'selected' or null; after reveal the real vote. */
  vote: string | null;
  isModerator: boolean;
  connected: boolean;
}

/** A user plus `id`, its key in `RoomState.users`: the clientId, or the socket id when the client sent none. */
export interface KeyedUser extends User {
  id: string;
}

export interface Story {
  id: string;
  number: string;
  title: string;
  finalPoints: string | null;
}

/** The active story as stored on the room (no id). */
export interface ActiveStory {
  number: string;
  title: string;
  finalPoints: string | null;
}

/** Payload of the server's `room:state` event (server.js makeRoomState). */
export interface RoomState {
  roomId: string;
  deck: string[];
  phase: Phase;
  story: ActiveStory | null;
  storyQueue: Story[];
  activeStoryId: string | null;
  users: Record<string, User>;
  youAreModerator: boolean;
  myId: string;
  mySocketId: string;
}

export interface ControlState {
  visible: boolean;
  enabled: boolean;
}

export interface LabelledControlState extends ControlState {
  label: string;
}

/** Output of `deriveControls` in public/session-machine.js. */
export interface ControlConfig {
  create: LabelledControlState;
  name: ControlState;
  join: LabelledControlState;
  emoji: ControlState;
  moderatorControls?: boolean;
}

export type PillKind = '' | 'good' | 'warn';

export interface Pill {
  text: string;
  kind: PillKind;
}

export type ToastKind = 'error' | 'warn' | 'success';

export interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

export interface Metric {
  label: string;
  value: string;
  final?: boolean;
}

export type UserRole = 'facilitator' | 'voter';
