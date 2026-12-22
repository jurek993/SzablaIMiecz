import { describe, expect, it } from 'vitest';
import { chooseAiAction } from '../../src/ai/engine-ai';
import {
  applyBattleAction,
  createBattleState,
  type BattleState,
  type CardInstance,
} from '../../src/game/battle';
import {
  BRIBE_HIGH_MORALE_REASON,
  describeBribePreview,
  describeMercenaryLoyaltyWarnings,
  getMercenaryBribeStatus,
  getPlayableRows,
} from '../../src/game/battle-queries';
import { validateHistoricalSwapLimits } from '../../src/game/campaign';
import { battleEventsToLog } from '../../src/game/log';
import { scoreBattleCard, scoreBattleRow } from '../../src/game/scoring';
import { loadBattleState, saveBattleState } from '../../src/save/campaign-save';
import { renderBattleScreen } from '../../src/ui/battle-screen';
import { CARD_DEFINITIONS } from '../../src/content/cards';

const inst = (
  uid: string,
  definitionId: string,
  extra?: Partial<CardInstance>,
): CardInstance => ({
  uid,
  definitionId,
  damage: 0,
  bonus: 0,
  ...extra,
});

function baseState(overrides?: Partial<BattleState>): BattleState {
  const base = createBattleState({
    seed: 108,
    terrainId: 'plain',
    player: { factionId: 'poland', leaderId: 'pl_l1' },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });
  return { ...base, ...overrides };
}

class MemoryStorage {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe('mercenary loyalty tests (triggers, ordering, outcomes, round reset)', () => {
  it('triggers once per round from enemy hero/leader, morale drop, or 9+ unit in same row (after play bonuses)', () => {
    const base = baseState();

    // 1. Trigger: enemy plays hero while mercenary is at Stabilne -> stands, silent log, marked tested so later Panika doesn't re-test
    const stableState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [inst('p-hero', 'pl_jan_iii_sobieski')],
        },
        ai: {
          ...base.sides.ai,
          board: {
            ...base.sides.ai.board,
            close: [inst('ai-merc', 'hist_nt_kompania_najemna')],
          },
        },
      },
    };
    const afterHero = applyBattleAction(stableState, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-hero',
      row: 'close',
    });
    expect(afterHero.events).toContainEqual(
      expect.objectContaining({
        type: 'mercenary-loyalty-tested',
        cardUid: 'ai-merc',
        trigger: 'hero-or-leader',
        outcome: 'stood',
      }),
    );
    // Silent log when standing
    expect(
      battleEventsToLog(afterHero.events, afterHero.state).some(
        (entry) => entry.event.type === 'mercenary-loyalty-tested',
      ),
    ).toBe(false);
    expect(afterHero.state.sides.ai.board.close[0]?.loyaltyTestedThisRound).toBe(true);

    // Dropping morale to Panika afterwards does NOT re-test in same round
    const afterPanicDrop = applyBattleAction(
      { ...afterHero.state, activePlayer: 'player', phase: 'PLAYER_TURN' },
      { type: 'ADJUST_MORALE', actor: 'player', target: 'ai', row: 'close', delta: -2 },
    );
    expect(
      afterPanicDrop.events.filter((e) => e.type === 'mercenary-loyalty-tested'),
    ).toHaveLength(0);
    expect(afterPanicDrop.state.sides.ai.board.close).toHaveLength(1);

    // 2. Trigger: enemy plays unit reaching 9+ strength AFTER Natarcie (+3) in same row while mercenary is at Chwiejne
    const strongUnitState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          activeOrder: 'natarcie',
          hand: [inst('p-hetman', 'pl_hetman')], // str 7 + Natarcie 3 = 10 >= 9
        },
        ai: {
          ...base.sides.ai,
          morale: { close: -1, ranged: 0, siege: 0 },
          board: {
            ...base.sides.ai.board,
            close: [inst('ai-merc', 'hist_nt_kompania_najemna')],
          },
        },
      },
    };
    const afterStrong = applyBattleAction(strongUnitState, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-hetman',
      row: 'close',
    });
    expect(afterStrong.events).toContainEqual(
      expect.objectContaining({
        type: 'mercenary-loyalty-tested',
        cardUid: 'ai-merc',
        trigger: 'strong-unit',
        outcome: 'wavered',
      }),
    );
    const waveringMerc = afterStrong.state.sides.ai.board.close[0]!;
    expect(waveringMerc.wavering).toBe(true);
    expect(scoreBattleCard(afterStrong.state, 'ai', 'close', waveringMerc)).toBe(5); // 7 - 2
    expect(
      battleEventsToLog(afterStrong.events, afterStrong.state).map((e) => e.text),
    ).toContain('Kompania najemna waha się, -2 siły.');

    // 3. Trigger: morale drops to Panika -> escapes to owner's hand, blocked from replay in same round, restored next round
    const panicDropState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          morale: { close: -1, ranged: 0, siege: 0 },
          board: {
            ...base.sides.ai.board,
            close: [inst('ai-merc', 'hist_nt_kompania_najemna')],
          },
        },
      },
    };
    const afterPanic = applyBattleAction(panicDropState, {
      type: 'ADJUST_MORALE',
      actor: 'player',
      target: 'ai',
      row: 'close',
      delta: -1,
    });
    expect(afterPanic.state.sides.ai.board.close).toHaveLength(0);
    expect(afterPanic.state.sides.ai.grave).toHaveLength(0);
    expect(afterPanic.state.sides.ai.unitDiedThisRound).toBe(false);
    expect(afterPanic.events.some((e) => e.type === 'unit-died')).toBe(false);
    expect(afterPanic.state.sides.ai.hand[0]).toMatchObject({
      uid: 'ai-merc',
      fledThisRound: true,
      loyaltyTestedThisRound: true,
    });
    expect(
      battleEventsToLog(afterPanic.events, afterPanic.state).map((e) => e.text),
    ).toContain('Kompania najemna ucieka z pola bitwy.');

    // Cannot be replayed in the same round
    expect(() =>
      applyBattleAction(
        { ...afterPanic.state, activePlayer: 'ai', phase: 'AI_TURN' },
        { type: 'PLAY_CARD', actor: 'ai', cardUid: 'ai-merc', row: 'close' },
      ),
    ).toThrow(/uciekł w tej rundzie/i);

    // Next round clears fled/wavering/tested flags and restores full strength
    const roundPending = {
      ...afterPanic.state,
      phase: 'ROUND_PENDING' as const,
      activePlayer: null,
    };
    const ended = applyBattleAction(roundPending, { type: 'END_ROUND' });
    const nextRound = applyBattleAction(ended.state, { type: 'START_NEXT_ROUND' });
    const restoredMerc = nextRound.state.sides.ai.hand.find((c) => c.uid === 'ai-merc');
    expect(restoredMerc).toBeDefined();
    expect(restoredMerc?.fledThisRound).toBeUndefined();
    expect(restoredMerc?.wavering).toBeUndefined();
    expect(restoredMerc?.loyaltyTestedThisRound).toBeUndefined();
  });

  it('resolves triggering card effects before testing, skips dead mercenaries, and tests multiple mercenaries strongest-first then left-to-right', () => {
    const base = baseState();

    // Leader fr_l1 kills a damaged mercenary (hp 2) -> NO loyalty test for dead mercenary!
    const killBeforeTestState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: { ...base.sides.player, factionId: 'france', leaderId: 'fr_l1' },
        ai: {
          ...base.sides.ai,
          morale: { close: -2, ranged: 0, siege: 0 },
          board: {
            ...base.sides.ai.board,
            close: [inst('dying-merc', 'hist_nt_kompania_najemna', { damage: 5 })],
          },
        },
      },
    };
    const afterLeaderKill = applyBattleAction(killBeforeTestState, {
      type: 'USE_LEADER',
      actor: 'player',
    });
    expect(afterLeaderKill.events.some((e) => e.type === 'unit-died')).toBe(true);
    expect(
      afterLeaderKill.events.some((e) => e.type === 'mercenary-loyalty-tested'),
    ).toBe(false);

    // Multiple mercenaries: Landsknechci (str 8) > left Kompania (str 7) > right Kompania (str 7)
    const multiState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          morale: { close: -1, ranged: 0, siege: 0 },
          board: {
            ...base.sides.ai.board,
            close: [
              inst('left-7', 'hist_nt_kompania_najemna'),
              inst('mid-8', 'hist_es_landsknechci'),
              inst('right-7', 'hist_nt_kompania_najemna'),
            ],
          },
        },
      },
    };
    const afterLeader = applyBattleAction(multiState, {
      type: 'USE_LEADER',
      actor: 'player',
    });
    const testOrder = afterLeader.events
      .filter(
        (e): e is Extract<typeof e, { type: 'mercenary-loyalty-tested' }> =>
          e.type === 'mercenary-loyalty-tested',
      )
      .map((e) => e.cardUid);
    expect(testOrder).toEqual(['mid-8', 'left-7', 'right-7']);
  });

  it('does not allow Fortification to prevent loyalty test or escape, and recalculates row bonuses cleanly on escape', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      terrainId: 'plain', // plain gives +3 close if >= 2 units in close
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          morale: { close: -2, ranged: 0, siege: 0 },
          fortification: {
            uid: 'ai-wall',
            definitionId: 'hist_pl_jasna_gora',
            defense: 6,
            maxDefense: 6,
            playedRound: 1,
          },
          board: {
            ...base.sides.ai.board,
            close: [
              inst('ai-merc', 'hist_nt_kompania_najemna'),
              inst('ai-ally', 'pl_szlachcic'),
            ],
          },
        },
      },
    };
    expect(scoreBattleRow(state, 'ai', 'close').terrainDelta).toBe(3);

    const afterLeader = applyBattleAction(state, {
      type: 'USE_LEADER',
      actor: 'player',
    });
    // Mercenary fled despite active Fortification, and plain +3 bonus recalculated to 0 (only 1 unit left)
    expect(afterLeader.state.sides.ai.board.close).toHaveLength(1);
    expect(afterLeader.state.sides.ai.fortification?.defense).toBe(6);
    expect(scoreBattleRow(afterLeader.state, 'ai', 'close').terrainDelta).toBe(0);
  });
});

describe('mercenary faction & neutral variants', () => {
  it('Szkoci w służbie koronnej ignores Chwiejne and 9+ units, never wavers, flees only on Panika', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          activeOrder: 'natarcie',
          hand: [inst('p-hetman', 'pl_hetman')],
        },
        ai: {
          ...base.sides.ai,
          morale: { close: 0, ranged: 0, siege: 0 },
          board: {
            ...base.sides.ai.board,
            close: [inst('szkoci', 'hist_pl_szkoci_koronne')],
          },
        },
      },
    };

    // Morale drops to Chwiejne (-1): Szkoci does NOT test or waver
    const afterShaky = applyBattleAction(state, {
      type: 'ADJUST_MORALE',
      actor: 'player',
      target: 'ai',
      row: 'close',
      delta: -1,
    });
    expect(
      afterShaky.events.some((e) => e.type === 'mercenary-loyalty-tested'),
    ).toBe(false);
    expect(afterShaky.state.sides.ai.board.close[0]?.wavering).toBeUndefined();

    // Enemy 9+ unit in same row: Szkoci does NOT test
    const afterStrong = applyBattleAction(afterShaky.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-hetman',
      row: 'close',
    });
    expect(
      afterStrong.events.some((e) => e.type === 'mercenary-loyalty-tested'),
    ).toBe(false);

    // Enemy Leader at Chwiejne: Szkoci tests and STANDS (no wavering!)
    const afterLeaderAtShaky = applyBattleAction(
      { ...afterStrong.state, activePlayer: 'player', phase: 'PLAYER_TURN' },
      { type: 'USE_LEADER', actor: 'player' },
    );
    expect(afterLeaderAtShaky.events).toContainEqual(
      expect.objectContaining({
        type: 'mercenary-loyalty-tested',
        cardUid: 'szkoci',
        outcome: 'stood',
      }),
    );
    expect(afterLeaderAtShaky.state.sides.ai.board.close[0]?.wavering).toBeUndefined();

    // Fresh round: morale drops to Panika (-2) -> Szkoci flees
    const panicSzkoci = applyBattleAction(
      {
        ...base,
        sides: {
          ...base.sides,
          ai: {
            ...base.sides.ai,
            morale: { close: -1, ranged: 0, siege: 0 },
            board: {
              ...base.sides.ai.board,
              close: [inst('szkoci-2', 'hist_pl_szkoci_koronne')],
            },
          },
        },
      },
      { type: 'ADJUST_MORALE', actor: 'player', target: 'ai', row: 'close', delta: -1 },
    );
    expect(panicSzkoci.state.sides.ai.board.close).toHaveLength(0);
    expect(panicSzkoci.state.sides.ai.hand[0]?.fledThisRound).toBe(true);
  });

  it('Pułk niemiecki never flees from hero/leader test (at worst wavers -2), flees only on Panika morale drop', () => {
    const base = baseState();
    const panicHeroState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          morale: { close: -2, ranged: 0, siege: 0 },
          board: {
            ...base.sides.ai.board,
            close: [inst('pulk', 'hist_fr_pulk_niemiecki')],
          },
        },
      },
    };
    const afterLeader = applyBattleAction(panicHeroState, {
      type: 'USE_LEADER',
      actor: 'player',
    });
    expect(afterLeader.events).toContainEqual(
      expect.objectContaining({
        type: 'mercenary-loyalty-tested',
        cardUid: 'pulk',
        outcome: 'wavered',
      }),
    );
    expect(afterLeader.state.sides.ai.board.close).toHaveLength(1);
    expect(
      scoreBattleCard(
        afterLeader.state,
        'ai',
        'close',
        afterLeader.state.sides.ai.board.close[0]!,
      ),
    ).toBe(6); // 8 - 2

    // Morale drop to Panika -> Pułk flees!
    const dropPanic = applyBattleAction(
      {
        ...base,
        sides: {
          ...base.sides,
          ai: {
            ...base.sides.ai,
            morale: { close: -1, ranged: 0, siege: 0 },
            board: {
              ...base.sides.ai.board,
              close: [inst('pulk-2', 'hist_fr_pulk_niemiecki')],
            },
          },
        },
      },
      { type: 'ADJUST_MORALE', actor: 'player', target: 'ai', row: 'close', delta: -1 },
    );
    expect(dropPanic.state.sides.ai.board.close).toHaveLength(0);
    expect(dropPanic.state.sides.ai.hand[0]?.fledThisRound).toBe(true);
  });

  it('Landsknechci cesarscy gets +2 (8 -> 10) only at Zapał and loses it when morale drops', () => {
    const base = baseState();
    const card = inst('lands', 'hist_es_landsknechci');
    const atZeal: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          morale: { close: 2, ranged: 0, siege: 0 },
          board: { ...base.sides.player.board, close: [card] },
        },
      },
    };
    expect(scoreBattleCard(atZeal, 'player', 'close', card)).toBe(10);

    const atPewne = applyBattleAction(atZeal, {
      type: 'ADJUST_MORALE',
      actor: 'player',
      target: 'player',
      row: 'close',
      delta: -1,
    }).state;
    expect(scoreBattleCard(atPewne, 'player', 'close', card)).toBe(8);
  });

  it('Wołosi hospodarscy grants +1 Proch on Panika escape and on bribery, capped at 3 with overflow log', () => {
    const base = baseState();
    const wolosiPanic: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          powder: 1,
          morale: { close: 0, ranged: -2, siege: 0 },
          board: {
            ...base.sides.ai.board,
            ranged: [inst('wolosi', 'hist_os_wolosi_hospodarscy')],
          },
        },
      },
    };
    const afterLeader = applyBattleAction(wolosiPanic, {
      type: 'USE_LEADER',
      actor: 'player',
    });
    expect(afterLeader.state.sides.ai.powder).toBe(2);
    expect(
      battleEventsToLog(afterLeader.events, afterLeader.state).some((e) =>
        e.text.includes('+1 Proch'),
      ),
    ).toBe(true);

    // Bribery at 3/3 powder -> overflow logged, capped at 3
    const wolosiCap: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [inst('p-card', 'pl_szlachcic')],
        },
        ai: {
          ...base.sides.ai,
          powder: 3,
          morale: { close: 0, ranged: 0, siege: 0 },
          board: {
            ...base.sides.ai.board,
            ranged: [inst('wolosi-2', 'hist_os_wolosi_hospodarscy')],
          },
        },
      },
    };
    const afterBribe = applyBattleAction(wolosiCap, {
      type: 'BRIBE_MERCENARY',
      actor: 'player',
      target: 'ai',
      row: 'ranged',
      cardUid: 'wolosi-2',
      discardCardUid: 'p-card',
    });
    expect(afterBribe.state.sides.ai.powder).toBe(3);
    expect(afterBribe.events).toContainEqual(
      expect.objectContaining({
        type: 'powder-changed',
        actor: 'ai',
        overflow: true,
        reason: 'mercenary',
      }),
    );
    expect(
      battleEventsToLog(afterBribe.events, afterBribe.state).some((e) =>
        e.text.includes('nadwyżka przepada'),
      ),
    ).toBe(true);
  });

  it('Kompania najemna allows choosing Close or Ranged on play', () => {
    const def = CARD_DEFINITIONS.find((c) => c.id === 'hist_nt_kompania_najemna')!;
    expect(getPlayableRows(def)).toEqual(['close', 'ranged']);
  });
});

describe('mercenary bribery, preview, limits, AI, UI & save migration', () => {
  it('enforces bribery cost, turn consumption, Pewne/Zapał block reason, and allows bribery after opponent pass', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [inst('p-discard', 'pl_szlachcic')],
        },
        ai: {
          ...base.sides.ai,
          passed: true,
          morale: { close: 1, ranged: 0, siege: 0 },
          board: {
            ...base.sides.ai.board,
            close: [inst('ai-pewne', 'hist_pl_szkoci_koronne')],
            ranged: [inst('ai-stable', 'hist_nt_kompania_najemna')],
          },
        },
      },
    };

    const blocked = getMercenaryBribeStatus(state, 'player', 'close', 'ai-pewne');
    expect(blocked.canBribe).toBe(false);
    expect(blocked.blockMessage).toBe(BRIBE_HIGH_MORALE_REASON);
    expect(() =>
      applyBattleAction(state, {
        type: 'BRIBE_MERCENARY',
        actor: 'player',
        target: 'ai',
        row: 'close',
        cardUid: 'ai-pewne',
        discardCardUid: 'p-discard',
      }),
    ).toThrow(BRIBE_HIGH_MORALE_REASON);

    // Allowed at Stabilne even after opponent passed!
    const preview = describeBribePreview(
      state,
      'player',
      'ranged',
      'ai-stable',
      'p-discard',
    );
    expect(preview?.lines.join(' ')).toContain('Koszt:');
    expect(preview?.lines.join(' ')).toContain('Stabilne');

    const result = applyBattleAction(state, {
      type: 'BRIBE_MERCENARY',
      actor: 'player',
      target: 'ai',
      row: 'ranged',
      cardUid: 'ai-stable',
      discardCardUid: 'p-discard',
    });
    expect(result.state.sides.player.hand).toHaveLength(0);
    expect(result.state.sides.player.grave.map((c) => c.uid)).toContain('p-discard');
    expect(result.state.sides.ai.board.ranged).toHaveLength(0);
    expect(result.state.sides.ai.hand[0]).toMatchObject({
      uid: 'ai-stable',
      fledThisRound: true,
    });
    // Opponent already passed -> player retains turn
    expect(result.state.activePlayer).toBe('player');
    expect(
      battleEventsToLog(result.events, result.state).some((e) =>
        e.text.includes('Kompania najemna przekupiony, wraca na rękę właściciela'),
      ),
    ).toBe(true);
  });

  it('produces shared preview warnings for hero/leader against Panika & Chwiejne mercenaries and enforces swap limits', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          morale: { close: -2, ranged: -1, siege: 0 },
          board: {
            ...base.sides.ai.board,
            close: [inst('m-panic', 'hist_es_landsknechci')],
            ranged: [inst('m-shaky', 'hist_os_wolosi_hospodarscy')],
          },
        },
      },
    };
    const warnings = describeMercenaryLoyaltyWarnings(state, {
      type: 'USE_LEADER',
      actor: 'player',
    });
    expect(warnings).toContain('Landsknechci cesarscy w Panice ucieknie');
    expect(warnings).toContain('Wołosi hospodarscy zawaha się, -2 siły');

    // Swap limits: max 2 mercenaries total, max 5 new types total
    expect(
      validateHistoricalSwapLimits('poland', {
        faction: ['hist_pl_szkoci_koronne'],
        neutral: ['hist_nt_kompania_najemna'],
      }).valid,
    ).toBe(true);
    expect(
      validateHistoricalSwapLimits('poland', {
        faction: ['hist_pl_szkoci_koronne', 'hist_pl_szkoci_koronne'],
        neutral: ['hist_nt_kompania_najemna'],
      }).valid,
    ).toBe(false);
    expect(
      validateHistoricalSwapLimits('poland', {
        faction: [
          'hist_pl_dziala_koronne',
          'hist_pl_wozy_amunicyjne',
          'hist_pl_jasna_gora',
          'hist_pl_szkoci_koronne',
        ],
        neutral: ['hist_nt_artyl_polowa', 'hist_nt_kompania_najemna'],
      }).violation,
    ).toBe('combined_total');
  });

  it('AI avoids playing mercenary in Panika, bribes when flipping round outcome, and skips bribery if hero/leader already causes flee', () => {
    const base = baseState();
    // AI avoids playing mercenary into Panika when another card exists
    const panicPlayState: BattleState = {
      ...base,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          morale: { close: -2, ranged: 0, siege: 0 },
          hand: [
            inst('ai-merc', 'hist_fr_pulk_niemiecki'),
            inst('ai-safe', 'fr_muszkieter_krolewski'),
          ],
        },
      },
    };
    const action1 = chooseAiAction(panicPlayState, 'ai');
    expect(action1).toMatchObject({ type: 'PLAY_CARD', cardUid: 'ai-safe' });

    // AI bribes 8-str mercenary at Stabilne using weak card when it flips round outcome
    const bribeState: BattleState = {
      ...base,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          passed: true,
          board: {
            ...base.sides.player.board,
            close: [inst('p-merc', 'hist_es_landsknechci')],
          },
        },
        ai: {
          ...base.sides.ai,
          leaderUsed: true,
          board: {
            ...base.sides.ai.board,
            ranged: [inst('ai-r', 'fr_muszkieter_krolewski')], // 4
          },
          hand: [inst('ai-weak', 'fr_dobosz_gwardii')], // str 3 < 8
        },
      },
    };
    const action2 = chooseAiAction(bribeState, 'ai');
    expect(action2).toMatchObject({
      type: 'BRIBE_MERCENARY',
      cardUid: 'p-merc',
      discardCardUid: 'ai-weak',
    });

    // AI does NOT waste bribery if player's mercenary is in Panika and AI's Leader already makes it flee!
    const freeFleeState: BattleState = {
      ...bribeState,
      sides: {
        ...bribeState.sides,
        player: {
          ...bribeState.sides.player,
          morale: { close: -2, ranged: 0, siege: 0 },
        },
        ai: {
          ...bribeState.sides.ai,
          leaderUsed: false,
        },
      },
    };
    const action3 = chooseAiAction(freeFleeState, 'ai');
    expect(action3.type).not.toBe('BRIBE_MERCENARY');
  });

  it('persists mercenary flags across save/load and migrates legacy battle saves cleanly', () => {
    const storage = new MemoryStorage();
    const base = baseState();
    const withFlags: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [
            inst('fled-merc', 'hist_pl_szkoci_koronne', {
              fledThisRound: true,
              loyaltyTestedThisRound: true,
            }),
          ],
          board: {
            ...base.sides.player.board,
            close: [
              inst('waver-merc', 'hist_fr_pulk_niemiecki', {
                wavering: true,
                loyaltyTestedThisRound: true,
              }),
            ],
          },
        },
      },
    };
    saveBattleState(storage, withFlags);
    const loaded = loadBattleState(storage);
    expect(loaded?.sides.player.hand[0]).toMatchObject({
      uid: 'fled-merc',
      fledThisRound: true,
      loyaltyTestedThisRound: true,
    });
    expect(loaded?.sides.player.board.close[0]).toMatchObject({
      uid: 'waver-merc',
      wavering: true,
      loyaltyTestedThisRound: true,
    });

    // Old battle save without any mercenary fields
    const legacy = structuredClone(base);
    storage.setItem('szabla-i-muszkiet.battle', JSON.stringify(legacy));
    const migrated = loadBattleState(storage);
    expect(migrated).not.toBeNull();
    expect(migrated?.sides.player.board.close).toEqual([]);
  });

  it('renders morale labels on every row, purse states, wavering badge, Landsknechci zeal, and disabled bribe button', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          morale: { close: 2, ranged: -1, siege: 0 },
          board: {
            close: [inst('p-lands', 'hist_es_landsknechci')],
            ranged: [inst('p-waver', 'hist_os_wolosi_hospodarscy', { wavering: true })],
            siege: [],
          },
        },
        ai: {
          ...base.sides.ai,
          morale: { close: 1, ranged: -2, siege: 0 },
          board: {
            close: [inst('ai-pewne', 'hist_fr_pulk_niemiecki')],
            ranged: [inst('ai-panic', 'hist_nt_kompania_najemna')],
            siege: [],
          },
        },
      },
    };
    const html = renderBattleScreen(state);
    expect(html).toContain('merc-purse-gold');
    expect(html).toContain('merc-purse-orange');
    expect(html).toContain('merc-purse-red');
    expect(html).toContain('str-mercenary-zeal');
    expect(html).toContain('merc-waver-badge');
    expect(html).toContain(BRIBE_HIGH_MORALE_REASON);
    // All 6 rows (even empty siege rows) show morale label
    expect(html.match(/class="lane-pill lane-morale/g)?.length).toBe(6);
  });
});
