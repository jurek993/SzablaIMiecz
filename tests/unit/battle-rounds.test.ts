import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  BattleActionError,
  createBattleState,
} from '../../src/game/battle';

function cardInstance(definitionId: string, uid: string, damage = 0, bonus = 0) {
  return { uid, definitionId, damage, bonus };
}

function createPendingRoundState() {
  const unit = CARD_DEFINITIONS.find(
    (card) => card.row === 'close' && !card.special && !card.traitor,
  );
  const drawCard = CARD_DEFINITIONS.find(
    (card) => card.row === 'ranged' && !card.special && !card.traitor,
  );
  if (!unit || !drawCard) throw new Error('Expected unit card definitions');

  const initial = createBattleState({
    seed: 912,
    terrainId: 'plain',
    player: {
      factionId: 'poland',
      leaderId: 'pl_l1',
      hand: [cardInstance(unit.id, 'p-board', 2, 3)],
      deck: [cardInstance(drawCard.id, 'p-draw')],
    },
    ai: {
      factionId: 'france',
      leaderId: 'fr_l1',
      deck: [cardInstance(drawCard.id, 'ai-draw')],
    },
  });
  const playerPlay = applyBattleAction(initial, {
    type: 'PLAY_CARD',
    actor: 'player',
    cardUid: 'p-board',
    row: 'close',
  });
  const aiPass = applyBattleAction(playerPlay.state, {
    type: 'PASS',
    actor: 'ai',
  });
  return applyBattleAction(aiPass.state, {
    type: 'PASS',
    actor: 'player',
  }).state;
}

describe('battle round lifecycle', () => {
  it('keeps a reserved Kozak off the board until the round ends', () => {
    const kozaks = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_kozacy_zap',
    );
    if (!kozaks) throw new Error('Expected Kozaks zaporoscy definition');

    const initial = createBattleState({
      seed: 912,
      terrainId: 'river',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [cardInstance(kozaks.id, 'p-kozaks')],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const played = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-kozaks',
      row: 'ranged',
      targetCardUid: 'RESERVE',
    });

    expect(played.state.sides.player.board.ranged).toEqual([]);
    expect(played.state.sides.player.reserve).toEqual({
      card: cardInstance(kozaks.id, 'p-kozaks'),
      row: 'ranged',
    });

    const aiPass = applyBattleAction(played.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const playerPass = applyBattleAction(aiPass.state, {
      type: 'PASS',
      actor: 'player',
    });
    const ended = applyBattleAction(playerPass.state, { type: 'END_ROUND' });

    expect(ended.state.sides.player.reserve).toBeNull();
    expect(ended.state.sides.player.board.ranged).toEqual([
      cardInstance(kozaks.id, 'p-kozaks'),
    ]);
    expect(ended.events).toContainEqual({
      type: 'reserve-revealed',
      actor: 'player',
      row: 'ranged',
      cardUid: 'p-kozaks',
    });
  });

  it('ends a pending round and starts the next with one draw per side', () => {
    const pending = createPendingRoundState();
    const ended = applyBattleAction(pending, { type: 'END_ROUND' });

    expect(ended.state.phase).toBe('ROUND_END');
    expect(ended.events).toEqual([{ type: 'round-ended', round: 1 }]);

    const nextRound = applyBattleAction(
      {
        ...ended.state,
        weather: { frost: true, fog: true, rain: true },
        sides: {
          ...ended.state.sides,
          player: {
            ...ended.state.sides.player,
            morale: { close: 2, ranged: -2, siege: 1 },
            rowDebuff: { close: 2, ranged: 1, siege: 3 },
            firstSiegeDmgReduced: true,
            playedSiegeThisRound: true,
            unitDiedThisRound: true,
            horn: { close: true, ranged: false, siege: true },
            fireTokens: 2,
            powder: 3,
            ordersUsed: { natarcie: true, salwa: false, manewr: false },
            activeOrder: 'natarcie',
            orderTriggered: true,
          },
          ai: {
            ...ended.state.sides.ai,
            vaubanShieldUsed: true,
            fireTokens: 1,
            powder: 2,
          },
        },
      },
      { type: 'START_NEXT_ROUND', winner: 'ai' },
    );

    expect(nextRound.state).toMatchObject({
      round: 2,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      nextStarter: 'ai',
      weather: { frost: false, fog: false, rain: false },
    });
    expect(nextRound.state.sides.player.hand.map((card) => card.uid)).toEqual([
      'p-draw',
    ]);
    expect(nextRound.state.sides.ai.hand.map((card) => card.uid)).toEqual([
      'ai-draw',
    ]);
    expect(nextRound.state.sides.player.grave).toHaveLength(1);
    expect(nextRound.state.sides.player.grave[0]).toMatchObject({
      uid: 'p-board',
      definitionId: pending.sides.player.board.close[0].definitionId,
      damage: 0,
      bonus: 0,
    });
    expect(nextRound.state.sides.player.board.close).toEqual([]);
    expect(nextRound.state.sides.player.passed).toBe(false);
    expect(nextRound.state.sides.player.leaderUsed).toBe(false);
    expect(nextRound.state.sides.player.playedSiegeThisRound).toBe(false);
    expect(nextRound.state.sides.player.unitDiedThisRound).toBe(false);
    expect(nextRound.state.sides.player.morale).toEqual({
      close: 0,
      ranged: 0,
      siege: 0,
    });
    expect(nextRound.state.sides.player.rowDebuff).toEqual({
      close: 0,
      ranged: 0,
      siege: 0,
    });
    expect(nextRound.state.sides.player.firstSiegeDmgReduced).toBe(false);
    expect(nextRound.state.sides.player.horn).toEqual({
      close: false,
      ranged: false,
      siege: false,
    });
    expect(nextRound.state.sides.ai.vaubanShieldUsed).toBe(false);
    expect(nextRound.state.sides.player.fireTokens).toBe(0);
    expect(nextRound.state.sides.player.powder).toBe(3);
    expect(nextRound.state.sides.ai.fireTokens).toBe(0);
    expect(nextRound.state.sides.ai.powder).toBe(2);
    expect(nextRound.state.sides.player.activeOrder).toBeNull();
    expect(nextRound.state.sides.player.orderTriggered).toBe(false);
    expect(nextRound.state.sides.player.ordersUsed.natarcie).toBe(true);
    expect(nextRound.events).toEqual([
      {
        type: 'round-started',
        round: 2,
        starter: 'ai',
        drawnCardUids: { player: 'p-draw', ai: 'ai-draw' },
      },
    ]);
  });

  it('starts the player after a drawn round and rejects out-of-order transitions', () => {
    const pending = createPendingRoundState();

    expect(() =>
      applyBattleAction(pending, {
        type: 'START_NEXT_ROUND',
        winner: 'draw',
      }),
    ).toThrow(BattleActionError);

    const ended = applyBattleAction(pending, { type: 'END_ROUND' });
    const nextRound = applyBattleAction(ended.state, {
      type: 'START_NEXT_ROUND',
      winner: 'draw',
    });

    expect(nextRound.state.activePlayer).toBe('player');
    expect(nextRound.state.phase).toBe('PLAYER_TURN');
    expect(nextRound.state.nextStarter).toBe('player');
  });
});
