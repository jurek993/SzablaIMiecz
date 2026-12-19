import { describe, expect, it } from 'vitest';
import { createStandardBattleState } from '../../src/game/battle-setup';

const playableFactions = ['poland', 'france', 'spain', 'ottoman'] as const;

describe('standard battle setup', () => {
  it('creates seeded, legacy-sized opening decks for every playable faction', () => {
    for (const [index, playerFactionId] of playableFactions.entries()) {
      const aiFactionId =
        playableFactions[(index + 1) % playableFactions.length];
      const state = createStandardBattleState(42, {
        playerFactionId,
        aiFactionId,
        terrainId: 'plain',
      });

      for (const side of Object.values(state.sides)) {
        expect(side.hand).toHaveLength(10);
        expect(side.hand.length + side.deck.length).toBe(20);
        expect(new Set([...side.hand, ...side.deck].map((card) => card.uid)).size)
          .toBe(20);
      }
    }
  });

  it('uses seeded legacy defaults reproducibly', () => {
    const first = createStandardBattleState(701);
    const replay = createStandardBattleState(701);

    expect(replay).toEqual(first);
    expect(first.sides.player.factionId).toBe('poland');
    expect(first.sides.ai.factionId).not.toBe('poland');
    expect(first.round).toBe(1);
    expect(first.phase).toBe('PLAYER_TURN');
  });
});
