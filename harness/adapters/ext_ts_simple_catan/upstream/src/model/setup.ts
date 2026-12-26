import type { GameState, PlayerState, PlayerColor } from './types';
import { PLAYER_COLORS, type FreqDeck } from './types';
import { INITIAL_BANK, emptyDeck } from './decks';
import { createBoard } from './board';

export function createInitialState(playerCount: number, seed: number): GameState {
  if (playerCount < 2 || playerCount > 4) {
    throw new Error(`Invalid playerCount: ${playerCount}. Must be 2-4.`);
  }

  const board = createBoard(seed);

  const players: PlayerState[] = PLAYER_COLORS
    .slice(0, playerCount)
    .map((color: PlayerColor) => ({
      color,
      resources: emptyDeck(),
      roadsBuilt: 0,
      settlementsBuilt: 0,
      citiesBuilt: 0,
      longestRoadLength: 0,
      victoryPoints: 0,
    }));

  const bank: FreqDeck = [...INITIAL_BANK];

  return {
    board,
    players,
    phase: { type: 'setup', round: 1, playerIndex: 0, placing: 'settlement' },
    currentPlayerIndex: 0,
    bank,
    turnNumber: 0,
    longestRoadHolder: null,
    diceRoll: null,
  };
}
