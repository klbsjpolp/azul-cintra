import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as gameLogic from '../utils/gameLogic';
import type { GameState } from '../types/game';
import Game from './Game';

vi.mock('../utils/gameLogic', { spy: true });

// Small steps let React render between timers, as it does in a browser
const advance = async (ms: number) => {
  for (let elapsed = 0; elapsed < ms; elapsed += 100) {
    await act(() => vi.advanceTimersByTimeAsync(100));
  }
};

const startFrom = (overrides: Partial<GameState>) => {
  const state = { ...gameLogic.initializeGame(), ...overrides };
  vi.mocked(gameLogic.initializeGame).mockImplementationOnce(() => state);
  render(<Game />);
};

const emptyTable = (): Partial<GameState> => ({
  factories: gameLogic.initializeGame().factories.map(factory => ({ ...factory, tiles: [] })),
  centerTiles: [],
});

describe('Game turn flow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays the AI turn after a delay and hands the turn back', async () => {
    startFrom({ currentPlayer: 'ai' });
    expect(screen.getByText('AI is thinking...')).toBeInTheDocument();

    await advance(1000);

    expect(screen.getByText('Your Turn')).toBeInTheDocument();
    expect(screen.getByText(/^AI (took|reset)/)).toBeInTheDocument();
  });

  it('drops the pending AI move when a new game starts', async () => {
    startFrom({ currentPlayer: 'ai' });
    await advance(500);
    vi.mocked(gameLogic.executeDraftAction).mockClear();
    const fresh = { ...gameLogic.initializeGame(), currentPlayer: 'human' as const };
    vi.mocked(gameLogic.initializeGame).mockImplementationOnce(() => fresh);
    fireEvent.click(screen.getByText('New Game'));

    await advance(5000);

    expect(screen.getByText('New game started!')).toBeInTheDocument();
    expect(gameLogic.executeDraftAction).not.toHaveBeenCalled();
  });

  it('prepares the next round once when a round ends on the AI turn', async () => {
    startFrom({ ...emptyTable(), currentPlayer: 'ai', firstPlayerToken: 'human' });
    expect(screen.getByText('Round 1 complete. Starting round 2...')).toBeInTheDocument();

    await advance(1500);
    expect(screen.getByText('Round 2 started!')).toBeInTheDocument();

    await advance(5000);
    expect(gameLogic.prepareNextRound).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Round 2/6')).toBeInTheDocument();
  });

  it.each(['human', 'ai'] as const)('stops after the last round on the %s turn', async currentPlayer => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    startFrom({ ...emptyTable(), currentPlayer, round: 6 });

    await advance(5000);

    expect(screen.getByText('Game Over! Calculating final scores...')).toBeInTheDocument();
    expect(gameLogic.prepareNextRound).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
