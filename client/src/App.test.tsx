// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders the level-1 heading inside the Jetstream providers', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Fibonacci Lean Agile Pointing System' }),
    ).toBeInTheDocument();
  });
});
