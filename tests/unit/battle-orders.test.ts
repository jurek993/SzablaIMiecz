import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  BattleActionError,
  createBattleState,
} from '../../src/game/battle';

function createState() {
  const hero = CARD_DEFINITIONS.find((card) => card.hero && card.row === 'close');
  const units = CARD_DEFINITIONS.filter(
    (card) =>
      card.row === 'close' &&
      !card.hero &&
      !card.special &&
      !card.traitor,
  ).slice(0, 2);
  if (!hero || units.length < 2) {
    throw new Error('Expected one close hero and two close units');
  }

  return createBattleState({
    seed: 912,
    terrainId: 'plain',
    player: {
      factionId: 'poland',
      leaderId: 'pl_l1',
      hand: [hero, ...units].map((card, index) => ({
        uid: `player-${index}`,
        definitionId: card.id,
        damage: 0,
        bonus: 0,
      })),
    },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });
}

describe('battle orders', () => {
  it('lets Natarcie boost only the first non-hero close unit', () => {
    const selected = applyBattleAction(createState(), {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'natarcie',
    });
    const hero = applyBattleAction(selected.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-0',
      row: 'close',
    });
    const aiPass = applyBattleAction(hero.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const firstUnit = applyBattleAction(aiPass.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-1',
      row: 'close',
    });
    const secondUnit = applyBattleAction(firstUnit.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-2',
      row: 'close',
    });

    expect(hero.state.sides.player.board.close[0].bonus).toBe(0);
    expect(hero.state.sides.player.orderTriggered).toBe(false);
    expect(firstUnit.state.sides.player.board.close[1].bonus).toBe(3);
    expect(secondUnit.state.sides.player.board.close[2].bonus).toBe(0);
    expect(secondUnit.state.sides.player.activeOrder).toBe('natarcie');
    expect(secondUnit.state.sides.player.orderTriggered).toBe(true);
    expect(firstUnit.events).toContainEqual({
      type: 'order-triggered',
      actor: 'player',
      order: 'natarcie',
    });
  });

  it('allows each order only once per battle', () => {
    const selected = applyBattleAction(createState(), {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'natarcie',
    });
    const playerPass = applyBattleAction(selected.state, {
      type: 'PASS',
      actor: 'player',
    });
    const aiPass = applyBattleAction(playerPass.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const ended = applyBattleAction(aiPass.state, { type: 'END_ROUND' });
    const nextRound = applyBattleAction(ended.state, {
      type: 'START_NEXT_ROUND',
      winner: 'draw',
    });

    expect(nextRound.state.sides.player.activeOrder).toBeNull();
    expect(nextRound.state.sides.player.ordersUsed.natarcie).toBe(true);
    expect(() =>
      applyBattleAction(nextRound.state, {
        type: 'CHOOSE_ORDER',
        actor: 'player',
        order: 'natarcie',
      }),
    ).toThrow(BattleActionError);
  });
});
