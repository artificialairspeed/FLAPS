/**
 * Pure derivations ported from the former public/app.js renderers. No DOM, no socket.
 */
import { isFinalizedValue } from '../../../public/story-revote.js';
import type { KeyedUser, Metric, Phase, RoomState, Story, User, UserRole } from './types';

export interface VoteStats {
  min: number;
  max: number;
  avg: string;
  median: number | string;
}

/** app.js calculateVoteStats: connected users only, '☕' and '?' excluded. */
export function calculateVoteStats(users: Record<string, User> | null | undefined): VoteStats | null {
  const votes = Object.values(users ?? {})
    .filter((u) => u.connected !== false)
    .map((u) => {
      const vote = u.vote;
      if (vote === '☕') return null;
      if (vote === '?') return null;
      return vote;
    })
    .filter((v): v is string => v != null && !Number.isNaN(Number(v)))
    .map(Number)
    .sort((a, b) => a - b);

  if (!votes.length) {
    return null;
  }

  const min = votes[0];
  const max = votes[votes.length - 1];
  const avg = (votes.reduce((a, b) => a + b, 0) / votes.length).toFixed(1);
  const median = votes.length % 2
    ? votes[(votes.length - 1) / 2]
    : ((votes[votes.length / 2 - 1] + votes[votes.length / 2]) / 2).toFixed(1);

  return { min, max, avg, median };
}

function placeholderMetrics(finalValue = '—'): Metric[] {
  return [
    { label: 'Final', value: finalValue },
    { label: 'Min', value: '—' },
    { label: 'Max', value: '—' },
    { label: 'Avg', value: '—' },
    { label: 'Median', value: '—' },
  ];
}

/** app.js renderResults / renderPlaceholderMetrics. */
export function buildMetrics(state: RoomState | null | undefined): Metric[] {
  if (!state || state.phase !== 'revealed') {
    return placeholderMetrics();
  }

  const stats = calculateVoteStats(state.users);
  if (!stats) {
    return placeholderMetrics(state.story?.finalPoints || '—');
  }

  const finalValue = state.story?.finalPoints || '—';
  const isFinal = !!state.story?.finalPoints;
  return [
    { label: 'Final', value: finalValue, final: isFinal },
    { label: 'Min', value: String(stats.min ?? '—') },
    { label: 'Max', value: String(stats.max ?? '—') },
    { label: 'Avg', value: String(stats.avg ?? '—') },
    { label: 'Median', value: String(stats.median ?? '—') },
  ];
}

/**
 * app.js partitionStoryQueue: pending (active story pinned first) and done,
 * both otherwise in queue order.
 */
export function partitionStoryQueue(
  queue: Story[],
  activeStoryId: string | null | undefined,
): { pending: Story[]; done: Story[] } {
  const pending: Story[] = [];
  const done: Story[] = [];
  queue.forEach((story) => {
    if (story && isFinalizedValue(story.finalPoints)) done.push(story);
    else pending.push(story);
  });

  pending.sort((a, b) => {
    if (a.id === activeStoryId) return -1;
    if (b.id === activeStoryId) return 1;
    return 0;
  });

  return { pending, done };
}

/** app.js renderUsers: moderators and voters, each sorted by name. */
export function splitUsers(users: Record<string, User> | null | undefined): {
  facilitators: KeyedUser[];
  voters: KeyedUser[];
} {
  const facilitators: KeyedUser[] = [];
  const voters: KeyedUser[] = [];
  Object.entries(users ?? {}).forEach(([id, u]) => {
    const keyed = { ...u, id };
    if (u.isModerator) facilitators.push(keyed);
    else voters.push(keyed);
  });
  facilitators.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  voters.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  return { facilitators, voters };
}

/**
 * app.js createUserItem status: `statusText` feeds the aria-label, `display`
 * is the visible text.
 */
export function userStatus(user: User, phase: Phase | string): { statusText: string; display: string } {
  if (phase === 'revealed') {
    const statusText = user.vote ?? '—';
    return { statusText, display: statusText };
  }
  return {
    statusText: user.vote === 'selected' ? 'Selected' : '—',
    display: user.vote === 'selected' ? '✔ Selected' : '—',
  };
}

/** app.js createUserItem aria-label. */
export function userAriaLabel(user: User, phase: Phase | string, role: UserRole): string {
  const roleLabel = role === 'facilitator' ? 'Facilitator' : 'Voter';
  const presenceLabel = user.connected === false ? ', Away' : '';
  return `${user.name}, ${roleLabel}${presenceLabel}, ${userStatus(user, phase).statusText}`;
}

/** app.js updateButtonStates: only connected users count toward voting. */
export function hasConnectedVotes(state: RoomState): boolean {
  return Object.values(state.users ?? {}).some((u) => u.connected !== false && !!u.vote && u.vote !== null);
}

export function revealDisabled(state: RoomState): boolean {
  return !state.youAreModerator || !state.activeStoryId || state.phase === 'revealed' || !hasConnectedVotes(state);
}

export function clearDisabled(state: RoomState): boolean {
  return !state.youAreModerator || !state.activeStoryId || !!state.story?.finalPoints || !hasConnectedVotes(state);
}

/** app.js room:state canFinalize. */
export function canFinalize(state: RoomState | null | undefined): boolean {
  return !!state && state.youAreModerator && state.phase === 'revealed' && !!state.activeStoryId;
}

/** Deck values that can be a final estimate ('?' and '☕' removed). */
export function numericDeck(deck: unknown): string[] {
  const d = Array.isArray(deck) ? (deck as string[]) : [];
  return d.filter((v) => v !== '?' && v !== '☕');
}

/**
 * app.js renderFinalPointsChips finalized test. Keeps the exact null/undefined
 * check (an empty string counts as finalized here).
 */
export function isStoryFinalizedForChips(state: RoomState | null | undefined): boolean {
  return state?.story?.finalPoints !== null && state?.story?.finalPoints !== undefined;
}

/** Visible label for a deck card. */
export function deckLabel(value: string): string {
  return value === '?' ? '❓' : value;
}

/**
 * Jira # input filter: strip characters other than letters, digits and dashes,
 * uppercase, and move the caret left by the number of characters removed
 * before it.
 */
export function sanitizeJira(value: string, caret: number): { value: string; caret: number } {
  const beforeCaret = value.slice(0, caret);
  const removedBeforeCaret = beforeCaret.length - beforeCaret.replace(/[^A-Za-z0-9-]/g, '').length;
  return {
    value: value.replace(/[^A-Za-z0-9-]/g, '').toUpperCase(),
    caret: caret - removedBeforeCaret,
  };
}

/** Queue card title, truncated to 50 characters plus '...'. */
export function truncateTitle(title: string): string {
  const maxTitleLength = 50;
  return title.length > maxTitleLength ? title.substring(0, maxTitleLength) + '...' : title;
}

/** Queue card Jira number (max 12 characters) or the 'JIRA-####' placeholder. */
export function displayNumber(number: string | null | undefined): string {
  return number ? number.substring(0, 12) : 'JIRA-####';
}
