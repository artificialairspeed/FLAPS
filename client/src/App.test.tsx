// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { RoomController, type RoomSocket } from './room/RoomController';

function idleSocket(): RoomSocket {
  return { connected: false, on() {}, off() {}, emit() {} };
}

describe('App', () => {
  it('renders the level-1 heading inside the Jetstream providers', () => {
    window.history.replaceState({}, '', '/');
    const controller = new RoomController({ socket: idleSocket() });
    controller.start();
    render(<App controller={controller} />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Fibonacci Lean Agile Pointing System' }),
    ).toBeInTheDocument();
    controller.dispose();
  });
});
