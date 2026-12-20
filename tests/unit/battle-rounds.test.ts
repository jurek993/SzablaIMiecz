import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  BattleActionError,
  canUseLeader,
  createBattleState,
  getMatchWinner,
} from '../../src/game/battle';
import {
  scoreBattleCard,
  scoreBattleSide,
} from '../../src/game/scoring';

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

function stateWithCloseCards(
  playerCards: ReturnType<typeof cardInstance>[],
  aiCards: ReturnType<typeof cardInstance>[],
) {
  const initial = createBattleState({
    seed: 912,
    terrainId: 'forest',
    player: { factionId: 'spain', leaderId: 'es_l1' },
    ai: { factionId: 'ottoman', leaderId: 'os_l1' },
  });
  return {
    ...initial,
    phase: 'ROUND_PENDING' as const,
    activePlayer: null,
    sides: {
      ...initial.sides,
      player: {
        ...initial.sides.player,
        board: { ...initial.sides.player.board, close: playerCards },
      },
      ai: {
        ...initial.sides.ai,
        board: { ...initial.sides.ai.board, close: aiCards },
      },
    },
  };
}

describe('battle round lifecycle', () => {
  it('applies the river penalty to the first non-hero close unit', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a close unit');
    const state = createBattleState({
      seed: 912,
      terrainId: 'river',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [cardInstance(unit.id, 'p-unit')],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    const result = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-unit',
      row: 'close',
    });

    expect(result.state.sides.player.firstCloseDone).toBe(true);
    expect(result.state.sides.player.board.close[0]?.terrainPenalty).toBe(-2);
  });

  it('applies the river penalty when a close reserve is revealed first', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a close unit');
    const created = createBattleState({
      seed: 913,
      terrainId: 'river',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const pending = {
      ...created,
      phase: 'ROUND_PENDING' as const,
      activePlayer: null,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          reserve: { card: cardInstance(unit.id, 'p-reserve'), row: 'close' as const },
        },
      },
    };

    const result = applyBattleAction(pending, { type: 'END_ROUND' });

    expect(result.state.sides.player.firstCloseDone).toBe(true);
    expect(result.state.sides.player.board.close[0]?.terrainPenalty).toBe(-2);
  });

  it('resolves the round score, gem loss, and result in the engine', () => {
    const pending = createPendingRoundState();
    const scores = {
      player: scoreBattleSide(pending, 'player'),
      ai: scoreBattleSide(pending, 'ai'),
    };

    const result = applyBattleAction(pending, { type: 'END_ROUND' });

    expect(result.state.phase).toBe('ROUND_END');
    expect(result.state.sides.player.gems).toBe(2);
    expect(result.state.sides.ai.gems).toBe(1);
    expect(result.state.roundResult).toEqual({
      round: 1,
      scores,
      winner: 'player',
    });
    expect(result.events).toContainEqual({
      type: 'round-resolved',
      round: 1,
      scores,
      winner: 'player',
      gems: { player: 2, ai: 1 },
      matchOver: false,
    });
    expect(result.state.sides.player.hand.map(({ uid }) => uid)).toContain(
      'p-draw',
    );
    expect(result.events).toContainEqual({
      type: 'cards-drawn',
      actor: 'player',
      count: 1,
      cardUids: ['p-draw'],
    });
  });

  it('ends the match when round resolution removes the final gem', () => {
    const pending = createPendingRoundState();
    const finalGemState = {
      ...pending,
      sides: {
        ...pending.sides,
        ai: { ...pending.sides.ai, gems: 1 },
      },
    };

    const result = applyBattleAction(finalGemState, { type: 'END_ROUND' });

    expect(result.state.phase).toBe('MATCH_END');
    expect(result.state.sides.ai.gems).toBe(0);
    expect(result.state.roundResult?.winner).toBe('player');
    expect(getMatchWinner(result.state)).toBe('player');
  });

  it('gives a tied round to France and removes the loser gem', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a unit card');

    const initial = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [cardInstance(unit.id, 'p-unit')],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [cardInstance(unit.id, 'ai-unit')],
      },
    });
    const playerPlay = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-unit',
      row: 'close',
    });
    const aiPlay = applyBattleAction(playerPlay.state, {
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'ai-unit',
      row: 'close',
    });
    const playerPass = applyBattleAction(aiPlay.state, {
      type: 'PASS',
      actor: 'player',
    });
    const aiPass = applyBattleAction(playerPass.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const result = applyBattleAction(aiPass.state, { type: 'END_ROUND' });

    expect(result.state.roundResult).toMatchObject({ winner: 'ai' });
    expect(result.state.roundResult?.scores.player).toBe(
      result.state.roundResult?.scores.ai,
    );
    expect(result.state.sides.player.gems).toBe(1);
    expect(result.state.sides.ai.gems).toBe(2);
  });

  it('removes one gem from each side when a non-French round is tied', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a close unit');

    const initial = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'spain',
        leaderId: 'es_l1',
        hand: [cardInstance(unit.id, 'p-unit')],
      },
      ai: {
        factionId: 'ottoman',
        leaderId: 'os_l1',
        hand: [cardInstance(unit.id, 'ai-unit')],
      },
    });
    const playerPlay = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-unit',
      row: 'close',
    });
    const aiPlay = applyBattleAction(playerPlay.state, {
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'ai-unit',
      row: 'close',
    });
    const playerPass = applyBattleAction(aiPlay.state, {
      type: 'PASS',
      actor: 'player',
    });
    const aiPass = applyBattleAction(playerPass.state, {
      type: 'PASS',
      actor: 'ai',
    });

    const result = applyBattleAction(aiPass.state, { type: 'END_ROUND' });

    expect(result.state.roundResult?.winner).toBe('draw');
    expect(result.state.sides.player.gems).toBe(1);
    expect(result.state.sides.ai.gems).toBe(1);
  });

  it('counts Dzik when its side trails by up to five points', () => {
    const boar = CARD_DEFINITIONS.find((card) => card.ability === 'hist_dzik');
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!boar || !unit) throw new Error('Expected Dzik and a close unit');
    const atStrength = (uid: string, strength: number) =>
      cardInstance(
        unit.id,
        uid,
        Math.max(unit.str - strength, 0),
        Math.max(strength - unit.str, 0),
      );
    const pending = stateWithCloseCards(
      [atStrength('p-unit', 5), cardInstance(boar.id, 'p-boar')],
      [atStrength('ai-unit', 6)],
    );
    const expectedScore =
      scoreBattleSide(pending, 'player') +
      scoreBattleCard(
        pending,
        'player',
        'close',
        cardInstance(boar.id, 'p-boar'),
        { includeDzik: true },
      );

    const result = applyBattleAction(pending, { type: 'END_ROUND' });

    expect(result.state.roundResult?.scores.player).toBe(expectedScore);
    expect(result.state.roundResult?.winner).toBe('player');
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'boar-helped', cardUid: 'p-boar' }),
    );
  });

  it('removes Dzik to the graveyard when its side is already leading', () => {
    const boar = CARD_DEFINITIONS.find((card) => card.ability === 'hist_dzik');
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!boar || !unit) throw new Error('Expected Dzik and a close unit');
    const atStrength = (uid: string, strength: number) =>
      cardInstance(
        unit.id,
        uid,
        Math.max(unit.str - strength, 0),
        Math.max(strength - unit.str, 0),
      );
    const pending = stateWithCloseCards(
      [atStrength('p-unit', 6), cardInstance(boar.id, 'p-boar')],
      [atStrength('ai-unit', 5)],
    );

    const result = applyBattleAction(pending, { type: 'END_ROUND' });

    expect(result.state.sides.player.board.close.map(({ uid }) => uid)).toEqual([
      'p-unit',
    ]);
    expect(result.state.sides.player.grave.map(({ uid }) => uid)).toContain(
      'p-boar',
    );
    expect(result.events).toContainEqual({
      type: 'boar-fled',
      actor: 'player',
      cardUid: 'p-boar',
    });
  });

  it('lets a tied Dzik reduce both sides close morale without scoring it', () => {
    const boar = CARD_DEFINITIONS.find((card) => card.ability === 'hist_dzik');
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!boar || !unit) throw new Error('Expected Dzik and a close unit');
    const atStrength = (uid: string, strength: number) =>
      cardInstance(
        unit.id,
        uid,
        Math.max(unit.str - strength, 0),
        Math.max(strength - unit.str, 0),
      );
    const pending = stateWithCloseCards(
      [atStrength('p-unit', 5), cardInstance(boar.id, 'p-boar')],
      [atStrength('ai-unit', 5)],
    );

    const result = applyBattleAction(pending, { type: 'END_ROUND' });

    expect(result.state.sides.player.morale.close).toBe(-1);
    expect(result.state.sides.ai.morale.close).toBe(-1);
    expect(result.state.roundResult?.scores).toEqual({ player: 4, ai: 4 });
    expect(result.state.roundResult?.winner).toBe('draw');
  });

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
    const strongUnit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!strongUnit) throw new Error('Expected a close unit');
    const aiLeading = {
      ...pending,
      sides: {
        ...pending.sides,
        ai: {
          ...pending.sides.ai,
          board: {
            ...pending.sides.ai.board,
            close: [cardInstance(strongUnit.id, 'ai-board', 0, 10)],
          },
        },
      },
    };
    const ended = applyBattleAction(aiLeading, { type: 'END_ROUND' });

    expect(ended.state.phase).toBe('ROUND_END');
    expect(ended.state.roundResult?.winner).toBe('ai');
    expect(ended.events).toContainEqual({ type: 'round-ended', round: 1 });
    expect(ended.events).toContainEqual(
      expect.objectContaining({ type: 'round-resolved', round: 1 }),
    );

    const nextRound = applyBattleAction(
      {
        ...ended.state,
        weather: { frost: true, fog: true, rain: true },
        sides: {
          ...ended.state.sides,
          player: {
            ...ended.state.sides.player,
            leaderUsed: true,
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
            leaderUsed: true,
            vaubanShieldUsed: true,
            fireTokens: 1,
            powder: 2,
          },
        },
      },
      { type: 'START_NEXT_ROUND' },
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
    expect(nextRound.state.sides.player.leaderUsed).toBe(true);
    expect(nextRound.state.sides.ai.leaderUsed).toBe(true);
    expect(canUseLeader(nextRound.state, 'player')).toBe(false);
    expect(canUseLeader(nextRound.state, 'ai')).toBe(false);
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
    expect(nextRound.state.sides.ai.powder).toBe(3);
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
      { type: 'powder-changed', actor: 'ai', delta: 1, powder: 3, reason: 'round-start' },
    ]);
  });

  it('starts the round winner and rejects out-of-order transitions', () => {
    const pending = createPendingRoundState();

    expect(() =>
      applyBattleAction(pending, {
        type: 'START_NEXT_ROUND',
      }),
    ).toThrow(BattleActionError);

    const ended = applyBattleAction(pending, { type: 'END_ROUND' });
    const nextRound = applyBattleAction(ended.state, {
      type: 'START_NEXT_ROUND',
    });

    expect(nextRound.state.activePlayer).toBe('player');
    expect(nextRound.state.phase).toBe('PLAYER_TURN');
    expect(nextRound.state.nextStarter).toBe('player');
  });
});
