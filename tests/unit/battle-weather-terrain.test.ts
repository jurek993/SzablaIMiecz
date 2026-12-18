import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import type {
  BattleRow,
  BattleState,
  CardInstance,
} from '../../src/game/battle';
import { createBattleState } from '../../src/game/battle';
import { scoreBattleRow, scoreBattleSide } from '../../src/game/scoring';

function card(definitionId: string, uid: string): CardInstance {
  return { uid, definitionId, damage: 0, bonus: 0 };
}

function stateWithBoard(
  terrainId: string,
  board: Record<BattleRow, CardInstance[]>,
): BattleState {
  const state = createBattleState({
    seed: 912,
    terrainId,
    player: { factionId: 'poland', leaderId: 'pl_l1' },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });

  return {
    ...state,
    sides: {
      ...state.sides,
      player: { ...state.sides.player, board },
    },
  };
}

function unitInRow(row: BattleRow) {
  const definition = CARD_DEFINITIONS.find(
    (candidate) =>
      candidate.row === row &&
      !candidate.hero &&
      !candidate.special &&
      !candidate.traitor &&
      !['bond', 'morale', 'row_synergy'].includes(candidate.ability),
  );
  if (!definition) throw new Error(`Expected a ${row} unit definition`);
  return definition;
}

describe('weather and terrain scoring', () => {
  it('applies weather only to its matching row and honors minimum weather strength', () => {
    const close = unitInRow('close');
    const ranged = unitInRow('ranged');
    const siege = unitInRow('siege');
    const state = {
      ...stateWithBoard('plain', {
        close: [card(close.id, 'close')],
        ranged: [card(ranged.id, 'ranged')],
        siege: [],
      }),
      weather: { frost: true, fog: false, rain: false },
    };

    expect(scoreBattleRow(state, 'player', 'close').cardsSum).toBe(
      close.minWeatherStr || 1,
    );
    expect(scoreBattleRow(state, 'player', 'ranged').cardsSum).toBe(ranged.str);

    const allWeathered = {
      ...state,
      weather: { frost: true, fog: true, rain: true },
      sides: {
        ...state.sides,
        player: {
          ...state.sides.player,
          board: {
            ...state.sides.player.board,
            siege: [card(siege.id, 'siege')],
          },
        },
      },
    };
    expect(scoreBattleRow(allWeathered, 'player', 'ranged').cardsSum).toBe(
      ranged.minWeatherStr || 1,
    );
    expect(scoreBattleRow(allWeathered, 'player', 'siege').cardsSum).toBe(
      siege.minWeatherStr || 1,
    );
  });

  it('adds the current plain and river row bonuses only when qualifying units exist', () => {
    const close = unitInRow('close');
    const ranged = unitInRow('ranged');
    const plainState = stateWithBoard('plain', {
      close: [card(close.id, 'close-1'), card(close.id, 'close-2')],
      ranged: [],
      siege: [],
    });
    const riverState = stateWithBoard('river', {
      close: [],
      ranged: [card(ranged.id, 'range-1'), card(ranged.id, 'range-2')],
      siege: [],
    });
    const emptyRiverState = stateWithBoard('river', {
      close: [],
      ranged: [],
      siege: [],
    });

    expect(scoreBattleRow(plainState, 'player', 'close')).toMatchObject({
      cardsSum: close.str * 2,
      moraleDelta: 0,
      terrainDelta: 3,
      total: close.str * 2 + 3,
      hasUnits: true,
    });
    expect(scoreBattleRow(riverState, 'player', 'ranged').terrainDelta).toBe(2);
    expect(scoreBattleSide(plainState, 'player')).toBe(close.str * 2 + 3);
    expect(scoreBattleRow(emptyRiverState, 'player', 'ranged')).toMatchObject({
      terrainDelta: 0,
      total: 0,
      hasUnits: false,
    });
  });
});
