// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../App';
import { RoomController, type RoomSocket } from '../room/RoomController';
import type { RoomState } from '../room/types';

type Handler = (...args: unknown[]) => void;

function createFakeSocket() {
  const handlers: Record<string, Handler[]> = {};
  const emitted: { event: string; payload: unknown }[] = [];
  const socket: RoomSocket & { emitted: typeof emitted; trigger(event: string, ...args: unknown[]): void } = {
    emitted,
    connected: true,
    on(event: string, cb: Handler) {
      (handlers[event] ||= []).push(cb);
    },
    off(event: string) {
      delete handlers[event];
    },
    emit(event: string, payload?: unknown) {
      emitted.push({ event, payload });
    },
    trigger(event: string, ...args: unknown[]) {
      (handlers[event] || []).forEach((cb) => cb(...args));
    },
  };
  return socket;
}

function roomState(youAreModerator: boolean): RoomState {
  return {
    roomId: 'ABC',
    deck: ['1', '2', '3', '5', '8', '?', '☕'],
    phase: 'voting',
    story: { number: 'FL-1', title: 'Active story', finalPoints: null },
    storyQueue: [
      { id: 's1', number: 'FL-1', title: 'Active story', finalPoints: null },
      { id: 's2', number: 'FL-2', title: 'Done story', finalPoints: '5' },
    ],
    activeStoryId: 's1',
    users: {
      me: { name: 'Me', emoji: '🚀', vote: null, isModerator: youAreModerator, connected: true },
      other: { name: 'Other', emoji: '', vote: 'selected', isModerator: !youAreModerator, connected: false },
    },
    youAreModerator,
    myId: 'me',
    mySocketId: 'sock',
  };
}

let controller: RoomController | null = null;

afterEach(() => {
  controller?.dispose();
  controller = null;
  sessionStorage.clear();
  localStorage.clear();
});

function boot(path: string, state: RoomState) {
  window.history.replaceState({}, '', path);
  const socket = createFakeSocket();
  controller = new RoomController({ socket });
  controller.start();
  render(<App controller={controller} />);
  act(() => socket.trigger('room:state', state));
  return socket;
}

describe('Board', () => {
  it('renders the facilitator board with form, queue actions, reveal and finalize', () => {
    boot('/room/ABC?mod=key', roomState(true));

    expect(within(screen.getByRole('tablist')).getByText('Estimate')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Story' })).toBeInTheDocument();
    expect(screen.getByLabelText('Jira Number')).toBeInTheDocument();
    expect(screen.getByLabelText('Story Title')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Story To Queue/ })).toBeInTheDocument();

    const pending = screen.getByRole('list', { name: 'Stories needing an estimate' });
    expect(within(pending).getByRole('button', { name: 'Delete story' })).toBeInTheDocument();
    expect(within(pending).getByRole('button', { name: 'Edit story' })).toBeInTheDocument();
    expect(within(pending).getByRole('button', { name: 'Vote' })).toBeDisabled();

    const done = screen.getByRole('list', { name: 'Stories with a finalized estimate' });
    expect(within(done).getByText('Final 5')).toBeInTheDocument();
    expect(within(done).getByRole('button', { name: /Re-Vote/ })).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Reveal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear / Revote' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Final points selection' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export \.md/ })).toBeEnabled();

    expect(screen.getByRole('table', { name: 'Connected users' })).toBeInTheDocument();
    expect(screen.getByText('Away')).toBeInTheDocument();
  });

  // The PBT harness reads raw attributes for speed; these pin the real accessible
  // names with role queries and click through user-event's pointer-events check.
  it('names the deck buttons, final-point segments and queue actions, and takes pointer clicks on them', async () => {
    const socket = boot('/room/ABC?mod=key', roomState(true));
    const user = userEvent.setup();
    const deck = screen.getByRole('group', { name: 'Voting deck' });
    for (const name of ['1', '2', '3', '5', '8', '❓', '☕']) {
      expect(within(deck).getByRole('button', { name })).toBeEnabled();
    }
    const finals = screen.getByRole('radiogroup', { name: 'Final points selection' });
    expect(within(finals).getAllByRole('radio').map((r) => r.textContent)).toEqual(['1', '2', '3', '5', '8']);
    for (const name of ['1', '2', '3', '5', '8']) {
      expect(within(finals).getByRole('radio', { name })).toBeInTheDocument();
    }
    const pending = screen.getByRole('list', { name: 'Stories needing an estimate' });
    const done = screen.getByRole('list', { name: 'Stories with a finalized estimate' });
    expect(within(pending).getByRole('button', { name: 'Vote' })).toBeDisabled();
    await user.click(within(deck).getByRole('button', { name: '5' }));
    expect(socket.emitted).toContainEqual({ event: 'vote:set', payload: { roomId: 'ABC', vote: '5' } });
    await user.click(within(done).getByRole('button', { name: 'Re-Vote' }));
    expect(socket.emitted.map((m) => m.event)).toContain('storyQueue:revote');
    await user.click(within(done).getByRole('button', { name: 'Delete story' }));
    expect(socket.emitted).toContainEqual({ event: 'storyQueue:remove', payload: { roomId: 'ABC', storyId: 's2' } });
    await user.click(within(pending).getByRole('button', { name: 'Edit story' }));
    expect(screen.getByRole('button', { name: /Save/ })).toBeInTheDocument();
  });
  it('hides facilitator controls for a participant', () => {
    boot('/room/ABC', roomState(false));

    expect(screen.getByRole('heading', { level: 2, name: 'Vote' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Jira Number')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add Story To Queue/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reveal' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Final points selection' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete story' })).not.toBeInTheDocument();

    const done = screen.getByRole('list', { name: 'Stories with a finalized estimate' });
    expect(within(done).getByText('Final 5')).toBeInTheDocument();
    expect(within(done).queryByRole('button', { name: /Re-Vote/ })).not.toBeInTheDocument();
  });
});
