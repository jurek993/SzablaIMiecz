import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import { shuffleWithSeed } from '../../src/game/rng';
import { createBattleState, type BattleSideSetup } from '../../src/game/battle';
import { simulateAIBattle } from '../../src/ai/engine-ai';

function createSide(
  factionId: 'poland' | 'france',
  leaderId: string,
  seed: number,
  prefix: string,
): BattleSideSetup {
  const pool = CARD_DEFINITIONS.filter(
    (card) => card.faction === factionId || card.faction === 'neutral',
  );
  const shuffled = shuffleWithSeed(pool, seed).items;
  const instances = shuffled.slice(0, 10).map((definition, index) => ({
    uid: `${prefix}-${index}`,
    definitionId: definition.id,
    damage: 0,
    bonus: 0,
  }));
  return {
    factionId,
    leaderId,
    hand: instances.slice(0, 5),
    deck: instances.slice(5),
  };
}

describe('seeded AI versus AI simulation', { timeout: 60_000 }, () => {
  it('reports the win rate across reproducible seeded battles', () => {
    const initialStates = Array.from({ length: 20 }, (_, index) => {
      const seed = index + 1;
      return createBattleState({
        seed,
        terrainId: 'plain',
        player: createSide('poland', 'pl_l1', seed, `player-${seed}`),
        ai: createSide('france', 'fr_l1', seed + 100, `ai-${seed}`),
      });
    });
    const results = initialStates.map((state) => simulateAIBattle(state));
    const replay = initialStates.map((state) => simulateAIBattle(state));
    const wins = results.filter((result) => result.winner === 'player').length;
    const losses = results.filter((result) => result.winner === 'ai').length;
    const draws = results.length - wins - losses;

    console.info(
      `AI vs AI win rate: player ${((wins / results.length) * 100).toFixed(1)}%, AI ${((losses / results.length) * 100).toFixed(1)}%, draws ${((draws / results.length) * 100).toFixed(1)}%.`,
    );
    expect(results).toHaveLength(20);
    expect(replay).toEqual(results);
    expect(results.every((result) => result.actions > 0)).toBe(true);
  });
});
