import { describe, expect, it } from 'vitest';
import { simulateAIBattle } from '../../src/ai/engine-ai';
import { createStandardBattleState } from '../../src/game/battle-setup';

describe('campaign-sized seeded battle simulation', { timeout: 60_000 }, () => {
  it('reports the historical Poland 20-card versus France 20-card matchup', () => {
    const sampleSize = 100;
    const firstSeed = 20261319;
    const results = Array.from({ length: sampleSize }, (_, index) =>
      simulateAIBattle(
        createStandardBattleState(firstSeed + index, {
          playerFactionId: 'poland',
          aiFactionId: 'france',
          playerDeckSize: 20,
          aiDeckSize: 20,
          terrainId: 'plain',
          playerHistoricalSwaps: {
            faction: ['hist_pl_lisowczycy', 'hist_pl_wybraniecka'],
            neutral: ['hist_nt_kozacy_zap', 'hist_nt_dzik'],
          },
        }),
      ),
    );
    const wins = results.filter((result) => result.winner === 'player').length;
    const losses = results.filter((result) => result.winner === 'ai').length;
    const draws = results.length - wins - losses;
    const winRate = (count: number) => (count / sampleSize) * 100;
    const swing = winRate(wins) - winRate(losses);

    console.info(
      `Historical Poland 20 vs France 20, plain; n=${sampleSize}, seeds=${firstSeed}-${firstSeed + sampleSize - 1}: player ${wins} (${winRate(wins).toFixed(1)}%), AI ${losses} (${winRate(losses).toFixed(1)}%), draws ${draws} (${winRate(draws).toFixed(1)}%), swing player-AI ${swing.toFixed(1)} pp.`,
    );
    expect(results).toHaveLength(sampleSize);
    expect(results.every((result) => result.actions > 0)).toBe(true);
  });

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
