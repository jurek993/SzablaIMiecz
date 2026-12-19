import { describe, expect, it } from 'vitest';
import { simulateAIBattle } from '../../src/ai/engine-ai';
import { createStandardBattleState } from '../../src/game/battle-setup';

describe('campaign-sized seeded battle simulation', () => {
  it('reports the summer Poland 14-card versus Barbarian 18-card fortress matchup', () => {
    const sampleSize = 100;
    const firstSeed = 20261219;
    const results = Array.from({ length: sampleSize }, (_, index) =>
      simulateAIBattle(
        createStandardBattleState(firstSeed + index, {
          playerFactionId: 'poland',
          aiFactionId: 'barbarian',
          playerDeckSize: 14,
          aiDeckSize: 18,
          terrainId: 'fortress',
          season: 'summer',
        }),
      ),
    );
    const wins = results.filter((result) => result.winner === 'player').length;
    const losses = results.filter((result) => result.winner === 'ai').length;
    const draws = results.length - wins - losses;
    const winRate = (count: number) => (count / sampleSize) * 100;
    const swing = winRate(wins) - winRate(losses);

    console.info(
      `Summer Poland 14 vs Barbarian 18, fortress; n=${sampleSize}, seeds=${firstSeed}-${firstSeed + sampleSize - 1}: player ${wins} (${winRate(wins).toFixed(1)}%), AI ${losses} (${winRate(losses).toFixed(1)}%), draws ${draws} (${winRate(draws).toFixed(1)}%), swing player-AI ${swing.toFixed(1)} pp.`,
    );
    expect(results).toHaveLength(sampleSize);
    expect(results.every((result) => result.actions > 0)).toBe(true);
  });
});
