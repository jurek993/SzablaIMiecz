import { describe, expect, it } from 'vitest';
import { chooseAiAction } from '../../src/ai/engine-ai';
import { applyBattleAction, createBattleState } from '../../src/game/battle';
import {
  getCardTargetCandidates,
  getMedicGraveEntries,
  isPlaySelectionComplete,
} from '../../src/game/battle-queries';
import { createBattleView } from '../../src/game/battle-view';
import { battleEventsToLog } from '../../src/game/log';
import { previewBattleAction } from '../../src/game/preview';
import { scoreBattleCard } from '../../src/game/scoring';
import {
  describeEngineTargetPreview,
  resolveBoardTargetingContext,
} from '../../src/ui/battle-targeting';

describe('player target choice and medic graveyard choice', () => {
  it('applies chosen single-target damage and matches engine preview exactly', () => {
    const base = createBattleState({
      seed: 101,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'pl-art', definitionId: 'pl_armaty_rzeczypospolitej', damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          board: {
            ...base.sides.ai.board,
            close: [
              { uid: 'weak-enemy', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 },
              { uid: 'strong-enemy', definitionId: 'fr_dartagnan', damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const action = {
      type: 'PLAY_CARD' as const,
      actor: 'player' as const,
      cardUid: 'pl-art',
      row: 'siege' as const,
      targetCardUid: 'weak-enemy',
    };
    const preview = previewBattleAction(state, action, 'player');
    const result = applyBattleAction(state, action);
    const targetPreview = describeEngineTargetPreview(
      createBattleView(state, 'player'),
      action,
      { kind: 'card', side: 'ai', row: 'close', cardUid: 'weak-enemy' },
    );

    const actualWeak = result.state.sides.ai.board.close.find((c) => c.uid === 'weak-enemy')!;
    const previewWeak = preview.state.sides.ai.board.close.find((c) => c.uid === 'weak-enemy')!;
    expect(scoreBattleCard(result.state, 'ai', 'close', actualWeak)).toBe(
      scoreBattleCard(preview.state, 'ai', 'close', previewWeak),
    );
    expect(actualWeak.damage).toBe(2);
    expect(result.state.sides.ai.board.close.find((c) => c.uid === 'strong-enemy')?.damage).toBe(0);
    expect(targetPreview.shortText).toBe('7 → 5 (-2)');
  });

  it('shows fortification interception warning in preview and matches actual result', () => {
    const base = createBattleState({
      seed: 102,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'pl-art', definitionId: 'pl_armaty_rzeczypospolitej', damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          fortification: {
            uid: 'ai-fort',
            definitionId: 'hist_fr_linie_vaubana',
            defense: 4,
            maxDefense: 4,
            playedRound: 1,
          },
          board: {
            ...base.sides.ai.board,
            ranged: [
              { uid: 'enemy-ranged', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };
    const action = {
      type: 'PLAY_CARD' as const,
      actor: 'player' as const,
      cardUid: 'pl-art',
      row: 'siege' as const,
      targetCardUid: 'enemy-ranged',
    };
    const targetPreview = describeEngineTargetPreview(
      createBattleView(state, 'player'),
      action,
      { kind: 'card', side: 'ai', row: 'ranged', cardUid: 'enemy-ranged' },
    );
    const result = applyBattleAction(state, action);

    expect(targetPreview.intercepted).toBe(true);
    expect(targetPreview.interceptionWarning).toContain('Linie Vaubana');
    expect(result.state.sides.ai.fortification?.defense).toBe(2);
    expect(result.state.sides.ai.board.ranged[0]?.damage).toBe(0);
  });

  it('supports player ally boost target choice and agile row target choice', () => {
    const base = createBattleState({
      seed: 103,
      terrainId: 'plain',
      player: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [
          { uid: 'fr-boost', definitionId: 'fr_strzelec_gwardii', damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'poland', leaderId: 'pl_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          board: {
            ...base.sides.player.board,
            close: [
              { uid: 'ally-a', definitionId: 'fr_dartagnan', damage: 0, bonus: 0 },
              { uid: 'ally-b', definitionId: 'fr_halabardnik_kardynala', damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'fr-boost',
      row: 'ranged',
      targetCardUid: 'ally-b',
    });
    expect(result.state.sides.player.board.close.find((c) => c.uid === 'ally-b')?.bonus).toBe(2);
    expect(result.state.sides.player.board.close.find((c) => c.uid === 'ally-a')?.bonus).toBe(0);
  });

  it('handles Tatarzy split (2x2 without duplicates) and single (1x4) modes', () => {
    const base = createBattleState({
      seed: 104,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'tatarzy', definitionId: 'pl_tatarzy', damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          board: {
            ...base.sides.ai.board,
            close: [
              { uid: 'e1', definitionId: 'fr_dartagnan', damage: 0, bonus: 0 },
              { uid: 'e2', definitionId: 'fr_halabardnik_kardynala', damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    // Duplicate target rejected
    expect(() =>
      applyBattleAction(state, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'tatarzy',
        row: 'close',
        volleyMode: 'split',
        targetCardUids: ['e1', 'e1'],
      }),
    ).toThrow(/distinct/i);

    // Split mode: 2 targets x 2 dmg
    const splitRes = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'tatarzy',
      row: 'close',
      volleyMode: 'split',
      targetCardUids: ['e1', 'e2'],
    });
    expect(splitRes.state.sides.ai.board.close.find((c) => c.uid === 'e1')?.damage).toBe(2);
    expect(splitRes.state.sides.ai.board.close.find((c) => c.uid === 'e2')?.damage).toBe(2);

    // Single mode: 1 target x 4 dmg
    const singleRes = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'tatarzy',
      row: 'close',
      volleyMode: 'single',
      targetCardUid: 'e1',
    });
    expect(singleRes.state.sides.ai.board.close.find((c) => c.uid === 'e1')?.damage).toBe(4);
    expect(singleRes.state.sides.ai.board.close.find((c) => c.uid === 'e2')?.damage).toBe(0);

    // Targeting context shows step counter & mode toggle
    const view = createBattleView(state, 'player');
    const step1 = resolveBoardTargetingContext(
      view,
      'tatarzy',
      { row: 'close', volleyMode: 'split' },
      null,
    );
    expect(step1.hasVolleyModeToggle).toBe(true);
    expect(step1.prompt).toContain('cel 1 z 2');
    const step2 = resolveBoardTargetingContext(
      view,
      'tatarzy',
      { row: 'close', volleyMode: 'split', targetCardUids: ['e1'] },
      null,
    );
    expect(step2.prompt).toContain('cel 2 z 2');
    expect(step2.pickedCardUids.has('e1')).toBe(true);
  });

  it('plays as a normal unit and logs no-target when no legal targets exist', () => {
    const state = createBattleState({
      seed: 105,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'tatarzy', definitionId: 'pl_tatarzy', damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    expect(isPlaySelectionComplete(state, 'player', 'tatarzy', { row: 'close' })).toBe(true);
    const result = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'tatarzy',
      row: 'close',
    });
    expect(result.state.sides.player.board.close.some((c) => c.uid === 'tatarzy')).toBe(true);
    expect(result.events).toContainEqual({
      type: 'effect-no-target',
      actor: 'player',
      cardUid: 'tatarzy',
      definitionId: 'pl_tatarzy',
      reason: 'no-target',
    });
    const log = battleEventsToLog(result.events, result.state, 'player');
    expect(log.some((entry) => entry.text.includes('brak legalnego celu'))).toBe(true);
  });

  it.each([
    ['pl_ksiadz', 'poland', 'pl_l1'],
    ['fr_medyk_gwardii', 'france', 'fr_l1'],
    ['es_kapelan_misjonarz', 'spain', 'es_l1'],
    ['os_medyk_hekim', 'ottoman', 'os_l1'],
  ] as const)(
    'lets %s revive a player-chosen unit, blocks heroes/specials, and logs revived name',
    (medicId, factionId, leaderId) => {
      const base = createBattleState({
        seed: 106,
        terrainId: 'plain',
        player: {
          factionId,
          leaderId,
          hand: [{ uid: 'medic-1', definitionId: medicId, damage: 0, bonus: 0 }],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const state = {
        ...base,
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            grave: [
              { uid: 'hero-grave', definitionId: 'pl_jan_iii_sobieski', damage: 0, bonus: 0 },
              { uid: 'spec-grave', definitionId: 'sp_horn', damage: 0, bonus: 0 },
              { uid: 'strong-grave', definitionId: 'pl_hetman', damage: 0, bonus: 0 },
              { uid: 'weak-grave', definitionId: 'pl_rycerz_ziemi', damage: 0, bonus: 0 },
            ],
          },
        },
      };

      const entries = getMedicGraveEntries(state, 'player', 'medic-1');
      expect(entries.find((e) => e.uid === 'hero-grave')?.eligible).toBe(false);
      expect(entries.find((e) => e.uid === 'hero-grave')?.disabledReason).toBe(
        'Bohatera nie można wskrzesić',
      );
      expect(entries.find((e) => e.uid === 'spec-grave')?.eligible).toBe(false);
      expect(entries.find((e) => e.uid === 'weak-grave')?.eligible).toBe(true);
      expect(entries.find((e) => e.uid === 'weak-grave')?.revivedStrength).toBe(5);

      // Selection requires choosing a grave card when eligible cards exist
      expect(isPlaySelectionComplete(state, 'player', 'medic-1', { row: 'ranged' })).toBe(false);

      // Cannot revive a hero
      expect(() =>
        applyBattleAction(state, {
          type: 'PLAY_CARD',
          actor: 'player',
          cardUid: 'medic-1',
          row: 'ranged',
          targetCardUid: 'hero-grave',
        }),
      ).toThrow(/cannot be revived/i);

      // Player chooses the weaker unit instead of the strongest
      const result = applyBattleAction(state, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'medic-1',
        row: 'ranged',
        targetCardUid: 'weak-grave',
      });
      expect(result.state.sides.player.board.close.some((c) => c.uid === 'weak-grave')).toBe(true);
      expect(result.state.sides.player.grave.some((c) => c.uid === 'strong-grave')).toBe(true);
      const log = battleEventsToLog(result.events, result.state, 'player');
      expect(log.some((entry) => entry.text.includes('Rycerz Ziemi'))).toBe(true);
    },
  );

  it('plays medic as a normal unit when grave is empty or has only heroes/specials', () => {
    const base = createBattleState({
      seed: 107,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'medic-1', definitionId: 'pl_ksiadz', damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          grave: [
            { uid: 'hero-grave', definitionId: 'pl_jan_iii_sobieski', damage: 0, bonus: 0 },
            { uid: 'spec-grave', definitionId: 'sp_horn', damage: 0, bonus: 0 },
          ],
        },
      },
    };

    expect(isPlaySelectionComplete(state, 'player', 'medic-1', { row: 'ranged' })).toBe(true);
    const result = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'medic-1',
      row: 'ranged',
    });
    expect(result.state.sides.player.board.ranged.some((c) => c.uid === 'medic-1')).toBe(true);
    expect(result.events).toContainEqual({
      type: 'effect-no-target',
      actor: 'player',
      cardUid: 'medic-1',
      definitionId: 'pl_ksiadz',
      reason: 'no-revive',
    });
  });

  it('AI deterministically revives the strongest non-hero card from its grave', () => {
    const base = createBattleState({
      seed: 108,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [{ uid: 'ai-medic', definitionId: 'fr_medyk_gwardii', damage: 0, bonus: 0 }],
      },
    });
    const state = {
      ...base,
      phase: 'AI_TURN' as const,
      activePlayer: 'ai' as const,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          grave: [
            { uid: 'ai-weak', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 },
            { uid: 'ai-hero', definitionId: 'fr_ludwik_xiii', damage: 0, bonus: 0 },
            { uid: 'ai-strong', definitionId: 'fr_dartagnan', damage: 0, bonus: 0 },
          ],
        },
      },
    };

    const action = chooseAiAction(state, 'ai');
    expect(action.type).toBe('PLAY_CARD');
    if (action.type === 'PLAY_CARD') {
      expect(action.targetCardUid).toBe('ai-strong');
    }
  });

  it('keeps Bond unchanged: pair doubles base strength', () => {
    const base = createBattleState({
      seed: 109,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          board: {
            ...base.sides.player.board,
            close: [
              { uid: 'h1', definitionId: 'pl_husaria', damage: 0, bonus: 0 },
              { uid: 'h2', definitionId: 'pl_husaria', damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };
    expect(scoreBattleCard(state, 'player', 'close', state.sides.player.board.close[0]!)).toBe(10);
    expect(scoreBattleCard(state, 'player', 'close', state.sides.player.board.close[1]!)).toBe(10);
    expect(getCardTargetCandidates(state, 'player', undefined)).toEqual([]);
  });
});
