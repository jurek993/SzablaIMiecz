import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  createBattleState,
  type BattleEvent,
} from '../../src/game/battle';
import { battleEventsToLog, groupBattleLogEntries } from '../../src/game/log';

describe('battle event log', () => {
  it('formats played-card log entries from engine events', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const result = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'unit',
      row: 'close',
    });

    expect(battleEventsToLog(result.events, result.state)).toContainEqual({
      event: result.events[0],
      text: `Gracz zagrywa ${unit.name} — Walka Wręcz.`,
    });
  });

  it('includes scouted hand cards and the Hidden Reserve named by events', () => {
    const handCard = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.special && !card.traitor,
    );
    const reserveCard = CARD_DEFINITIONS.find(
      (card) => card.row === 'ranged' && !card.special && !card.traitor,
    );
    if (!handCard || !reserveCard) {
      throw new Error('Expected scoutable card definitions');
    }
    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [
          { uid: 'scouted-hand', definitionId: handCard.id, damage: 0, bonus: 0 },
        ],
      },
    });
    const stateWithReserve = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          reserve: {
            card: {
              uid: 'scouted-reserve',
              definitionId: reserveCard.id,
              damage: 0,
              bonus: 0,
            },
            row: 'ranged' as const,
          },
        },
      },
    };
    const event: BattleEvent = {
      type: 'scout-revealed',
      actor: 'player',
      target: 'ai',
      handCardUids: ['scouted-hand'],
      reserve: { cardUid: 'scouted-reserve', row: 'ranged' },
    };

    expect(battleEventsToLog([event], stateWithReserve)).toEqual([
      {
        event,
        text: `Wywiad (Gracz): ${handCard.name}; Ukryty odwód: ${reserveCard.name} w Dystansie.`,
      },
    ]);
  });

  it('groups multi-effect turns into chronological cause-and-effect moves without ambiguous player wording', () => {
    const base = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'p-husaria', definitionId: 'pl_husaria', damage: 0, bonus: 0 }],
      },
      ai: {
        factionId: 'ottoman',
        leaderId: 'os_l1',
        hand: [{ uid: 'ai-sultan', definitionId: 'os_sultan_murad_iv', damage: 0, bonus: 0 }],
      },
    });
    const afterPlayer = applyBattleAction(base, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-husaria',
      row: 'close',
    });
    const afterAiOrder = applyBattleAction(afterPlayer.state, {
      type: 'CHOOSE_ORDER',
      actor: 'ai',
      order: 'salwa',
    });
    const afterAiPlay = applyBattleAction(afterAiOrder.state, {
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'ai-sultan',
      row: 'siege',
    });

    const entries = [
      ...battleEventsToLog(afterPlayer.events, afterPlayer.state),
      ...battleEventsToLog(afterAiOrder.events, afterAiOrder.state),
      ...battleEventsToLog(afterAiPlay.events, afterAiPlay.state),
    ];
    expect(entries.some((e) => e.text.includes('gracza AI'))).toBe(false);
    expect(entries.some((e) => e.text === 'AI wykonuje rozkaz: Salwa.')).toBe(true);

    const groups = groupBattleLogEntries(entries);
    expect(groups).toHaveLength(3);
    expect(groups[0]).toMatchObject({
      stepNumber: 1,
      side: 'player',
      badgeLabel: 'TY',
      headline: { text: 'Gracz zagrywa Husaria — Walka Wręcz.' },
    });
    expect(groups[1]).toMatchObject({
      stepNumber: 2,
      side: 'ai',
      badgeLabel: 'WRÓG',
      headline: { text: 'AI wybiera rozkaz: Salwa.' },
    });
    expect(groups[1]?.effects[0]?.text).toContain('AI: +1 Proch (Salwa)');
    expect(groups[2]).toMatchObject({
      stepNumber: 3,
      side: 'ai',
      badgeLabel: 'WRÓG',
      headline: { text: 'AI zagrywa Sułtan Murad IV — Oblężenie.' },
    });
    expect(groups[2]?.effects.map((e) => e.text)).toEqual([
      'AI zmienia Ogień o +1 (1/3).',
      'AI wykonuje rozkaz: Salwa.',
      'AI zadaje 2 obr. karcie Husaria w Walce Wręcz.',
    ]);
  });
});
