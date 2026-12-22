import { describe, expect, it } from 'vitest';
import {
  buildMetrics,
  calculateVoteStats,
  canFinalize,
  clearDisabled,
  deckLabel,
  displayNumber,
  hasConnectedVotes,
  isStoryFinalizedForChips,
  numericDeck,
  partitionStoryQueue,
  revealDisabled,
  sanitizeJira,
  splitUsers,
  truncateTitle,
  userAriaLabel,
  userStatus,
} from './derive';
import { EMOJIS } from './constants';
import type { RoomState, Story, User } from './types';

function user(name: string, vote: string | null, extra: Partial<User> = {}): User {
  return { name, emoji: '', vote, isModerator: false, connected: true, ...extra };
}

function state(extra: Partial<RoomState> = {}): RoomState {
  return {
    roomId: 'ABC',
    deck: ['0', '1', '2', '3', '5', '8', '?', '☕'],
    phase: 'voting',
    story: { number: '', title: 'Add Story to Queue', finalPoints: null },
    storyQueue: [],
    activeStoryId: 's1',
    users: {},
    youAreModerator: true,
    myId: 'me',
    mySocketId: 'sock',
    ...extra,
  };
}

describe('constants', () => {
  it('offers the 24 server-allowed emojis starting with 🙂', () => {
    expect(EMOJIS.length).toBeGreaterThan(1000);
    expect(EMOJIS[0]).toBe('🙂');
    expect(new Set(EMOJIS).size).toBe(EMOJIS.length);
  });
});

describe('calculateVoteStats', () => {
  it('ignores away users, coffee, question marks and non-numbers', () => {
    const stats = calculateVoteStats({
      a: user('a', '1'),
      b: user('b', '8'),
      c: user('c', '3'),
      d: user('d', '13', { connected: false }),
      e: user('e', '☕'),
      f: user('f', '?'),
      g: user('g', 'x'),
    });
    expect(stats).toEqual({ min: 1, max: 8, avg: '4.0', median: 3 });
  });

  it('averages the two middle votes for an even count', () => {
    expect(calculateVoteStats({ a: user('a', '1'), b: user('b', '2') })?.median).toBe('1.5');
  });

  it('returns null without numeric votes', () => {
    expect(calculateVoteStats({ a: user('a', '?') })).toBeNull();
    expect(calculateVoteStats(undefined)).toBeNull();
  });
});

describe('buildMetrics', () => {
  it('shows placeholders while voting and before any state', () => {
    const labels = buildMetrics(state()).map((m) => `${m.label}:${m.value}`);
    expect(labels).toEqual(['Final:—', 'Min:—', 'Max:—', 'Avg:—', 'Median:—']);
    expect(buildMetrics(null)).toEqual(buildMetrics(state()));
  });

  it('shows the final value with placeholders when revealed without numeric votes', () => {
    const m = buildMetrics(state({ phase: 'revealed', story: { number: '', title: 't', finalPoints: '5' } }));
    expect(m[0]).toEqual({ label: 'Final', value: '5' });
    expect(m.slice(1).every((x) => x.value === '—')).toBe(true);
  });

  it('shows stats and flags a final value when revealed', () => {
    const m = buildMetrics(
      state({
        phase: 'revealed',
        story: { number: '', title: 't', finalPoints: '3' },
        users: { a: user('a', '2'), b: user('b', '5') },
      }),
    );
    expect(m).toEqual([
      { label: 'Final', value: '3', final: true },
      { label: 'Min', value: '2' },
      { label: 'Max', value: '5' },
      { label: 'Avg', value: '3.5' },
      { label: 'Median', value: '3.5' },
    ]);
  });
});

describe('partitionStoryQueue', () => {
  const q: Story[] = [
    { id: 'a', number: '', title: 'A', finalPoints: null },
    { id: 'b', number: '', title: 'B', finalPoints: '3' },
    { id: 'c', number: '', title: 'C', finalPoints: '  ' },
    { id: 'd', number: '', title: 'D', finalPoints: null },
  ];

  it('pins the active story first and treats blank finalPoints as pending', () => {
    const { pending, done } = partitionStoryQueue(q, 'd');
    expect(pending.map((s) => s.id)).toEqual(['d', 'a', 'c']);
    expect(done.map((s) => s.id)).toEqual(['b']);
  });
});

describe('users', () => {
  it('splits moderators from voters, each sorted by name', () => {
    const { facilitators, voters } = splitUsers({
      x: user('Zed', null),
      y: user('Amy', null),
      z: user('Mod', null, { isModerator: true }),
    });
    expect(facilitators.map((u) => u.name)).toEqual(['Mod']);
    expect(voters.map((u) => u.name)).toEqual(['Amy', 'Zed']);
    expect(facilitators.map((u) => u.id)).toEqual(['z']);
    expect(voters.map((u) => u.id)).toEqual(['y', 'x']);
  });

  it('derives status text and aria label', () => {
    expect(userStatus(user('a', 'selected'), 'voting')).toEqual({ statusText: 'Selected', display: '✔ Selected' });
    expect(userStatus(user('a', null), 'voting')).toEqual({ statusText: '—', display: '—' });
    expect(userStatus(user('a', '5'), 'revealed')).toEqual({ statusText: '5', display: '5' });
    expect(userAriaLabel(user('Ann', '5', { connected: false }), 'revealed', 'voter')).toBe('Ann, Voter, Away, 5');
    expect(userAriaLabel(user('Mo', null), 'voting', 'facilitator')).toBe('Mo, Facilitator, —');
  });
});

describe('button states', () => {
  it('counts only connected votes', () => {
    expect(hasConnectedVotes(state({ users: { a: user('a', 'selected', { connected: false }) } }))).toBe(false);
    expect(hasConnectedVotes(state({ users: { a: user('a', 'selected') } }))).toBe(true);
  });

  it('gates reveal and clear', () => {
    const voted = state({ users: { a: user('a', 'selected') } });
    expect(revealDisabled(voted)).toBe(false);
    expect(clearDisabled(voted)).toBe(false);
    expect(revealDisabled({ ...voted, phase: 'revealed' })).toBe(true);
    expect(revealDisabled({ ...voted, youAreModerator: false })).toBe(true);
    expect(clearDisabled({ ...voted, story: { number: '', title: '', finalPoints: '3' } })).toBe(true);
    expect(clearDisabled({ ...voted, activeStoryId: null })).toBe(true);
  });

  it('allows finalizing only for a revealed active story as moderator', () => {
    expect(canFinalize(state({ phase: 'revealed' }))).toBe(true);
    expect(canFinalize(state())).toBe(false);
    expect(canFinalize(state({ phase: 'revealed', activeStoryId: null }))).toBe(false);
    expect(canFinalize(null)).toBe(false);
  });
});

describe('deck and chips', () => {
  it('drops ? and ☕ from the finalize deck', () => {
    expect(numericDeck(['1', '?', '2', '☕'])).toEqual(['1', '2']);
    expect(numericDeck(undefined)).toEqual([]);
  });

  it('treats any non-null finalPoints as finalized for the chips', () => {
    expect(isStoryFinalizedForChips(state())).toBe(false);
    expect(isStoryFinalizedForChips(state({ story: { number: '', title: '', finalPoints: '' } }))).toBe(true);
    expect(isStoryFinalizedForChips(null)).toBe(false);
  });

  it('labels the ? card with an emoji', () => {
    expect(deckLabel('?')).toBe('❓');
    expect(deckLabel('5')).toBe('5');
  });
});

describe('text helpers', () => {
  it('sanitizes Jira input and moves the caret', () => {
    expect(sanitizeJira('ab_c-1', 4)).toEqual({ value: 'ABC-1', caret: 3 });
    expect(sanitizeJira('a b', 3)).toEqual({ value: 'AB', caret: 2 });
  });

  it('truncates titles over 50 characters', () => {
    expect(truncateTitle('x'.repeat(50))).toBe('x'.repeat(50));
    expect(truncateTitle('x'.repeat(51))).toBe('x'.repeat(50) + '...');
  });

  it('shows the Jira number or a placeholder', () => {
    expect(displayNumber('ABCDEFGHIJKLMN')).toBe('ABCDEFGHIJKL');
    expect(displayNumber('')).toBe('JIRA-####');
    expect(displayNumber(null)).toBe('JIRA-####');
  });
});
