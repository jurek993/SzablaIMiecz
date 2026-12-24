import { describe, expect, it } from 'vitest';
import {
  advanceCampaignAiTurn,
  createCampaignAiTurn,
  runCampaignAiArmyTurn,
} from '../../src/ai/campaign-ai';
import {
  CAMPAIGN_ECONOMY,
  campaignCardShop,
  campaignPoints,
  campaignProvinceCount,
  campaignStandings,
  chooseCampaignReward,
  createCampaignState,
  buyCampaignCard,
  recruitCampaignArmy,
  resolveCampaignBattle,
  type CampaignState,
} from '../../src/game/campaign';

function playerSpend(state: CampaignState): CampaignState {
  let next = state;
  if (
    next.armies.poland.length < 3 &&
    campaignPoints(next, 'poland') >= CAMPAIGN_ECONOMY.newArmyCost + 4
  ) {
    next = recruitCampaignArmy(next, 'poland');
  }
  for (let i = 0; i < 2; i += 1) {
    const weakest = [...next.armies.poland]
      .filter(
        (a) =>
          a.maxDeckSize < CAMPAIGN_ECONOMY.maxDeckSize &&
          a.lastCardPurchaseYear !== next.year,
      )
      .sort((a, b) => a.deckSize - b.deckSize)[0];
    if (!weakest) break;
    const offer = campaignCardShop(next, 'poland', weakest.id)
      .filter(
        (candidate) =>
          candidate.owned < candidate.stock &&
          campaignPoints(next, 'poland') >= candidate.cost + 7,
      )
      .sort((a, b) => b.str / b.cost - a.str / a.cost)[0];
    if (!offer) break;
    next = buyCampaignCard(next, 'poland', weakest.id, offer.cardId);
  }
  return next;
}

describe('economy balance simulation', { timeout: 60_000 }, () => {
  it('20-year campaigns stay competitive', () => {
    const wins: Record<string, number> = {};
    const rows: string[] = [];
    for (let seed = 1; seed <= 96; seed += 1) {
      let state = createCampaignState(seed * 7919, { gameLengthYears: 20 });
      let guard = 0;
      while (!state.isOver && guard < 40) {
        guard += 1;
        state = playerSpend(state);
        for (const army of [...state.armies.poland].filter((a) => a.movementPointsLeft > 0)) {
          if (state.isOver) break;
          // Symulacja: Polska gra jak AI (tymczasowo inna frakcja gracza).
          const turn = runCampaignAiArmyTurn(
            { ...state, playerFactionId: 'france' },
            'poland',
            army.id,
          );
          state = { ...turn.state, playerFactionId: 'poland' };
          if (turn.battle) {
            state = resolveCampaignBattle(
              state,
              turn.battle,
              (seed + guard) % 2 === 0 ? 'attacker' : 'defender',
            );
          }
          if (state.pendingReward) {
            state = chooseCampaignReward(
              state,
              state.pendingReward.cardIds[0] as string,
            );
          }
        }
        if (state.isOver) break;
        let session = createCampaignAiTurn(state);
        for (;;) {
          const result = advanceCampaignAiTurn(session);
          if (result.type === 'complete') {
            state = result.state;
            break;
          }
          // Bitwa AI z graczem: gracz broni się z szansą 50%.
          const won = (seed + guard) % 2 === 0;
          const resolved = resolveCampaignBattle(
            result.session.state,
            result.battle,
            won ? 'defender' : 'attacker',
          );
          session = { ...result.session, state: resolved };
          if (resolved.isOver) {
            state = resolved;
            break;
          }
        }
        if (state.pendingReward) {
          state = chooseCampaignReward(
            state,
            state.pendingReward.cardIds[0] as string,
          );
        }
      }
      const standings = campaignStandings(state);
      const winner = state.campaignWinner ?? standings[0]?.factionId ?? '?';
      wins[winner] = (wins[winner] ?? 0) + 1;
      rows.push(
        `seed ${seed}: winner=${winner} year=${state.year} ` +
          standings
            .map(
              (s) =>
                `${s.factionId}:${s.points}PW/${s.provinces}p/${state.armies[s.factionId].length}a`,
            )
            .join(' ') +
          ` barbarian:${campaignProvinceCount(state, 'barbarian')}p`,
      );
    }
    console.log(rows.join('\n'));
    console.log('wins', wins);
    expect(Object.keys(wins).length).toBeGreaterThan(1);
  }, 120_000);
});
