import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  createCampaignBattleOptions,
  createStandardBattleState,
} from '../../src/game/battle-setup';
import { applyBattleAction, getMulliganLimit } from '../../src/game/battle';

const playableFactions = ['poland', 'france', 'spain', 'ottoman'] as const;

describe('standard battle setup', () => {
  it('includes faction and neutral new-type cards including hidden orders and recon in quick battles within the 5-card limit', () => {
    for (const faction of playableFactions) {
      const aiFaction = playableFactions[(playableFactions.indexOf(faction) + 1) % playableFactions.length];
      const state = createStandardBattleState(101, { playerFactionId: faction, aiFactionId: aiFaction, terrainId: 'plain' });
      const playerIds = [...state.sides.player.hand, ...state.sides.player.deck].map((card) => card.definitionId);
      const aiIds = [...state.sides.ai.hand, ...state.sides.ai.deck].map((card) => card.definitionId);
      expect(playerIds.some((id) => CARD_DEFINITIONS.find((card) => card.id === id)?.poolGroup === faction && CARD_DEFINITIONS.find((card) => card.id === id)?.artillery)).toBe(true);
      expect(playerIds.some((id) => CARD_DEFINITIONS.find((card) => card.id === id)?.poolGroup === faction && CARD_DEFINITIONS.find((card) => card.id === id)?.logistics)).toBe(true);
      expect(playerIds.some((id) => CARD_DEFINITIONS.find((card) => card.id === id)?.poolGroup === faction && CARD_DEFINITIONS.find((card) => card.id === id)?.hiddenOrder)).toBe(true);
      expect(playerIds).toContain('hist_nt_tabor_wojenny');
      expect(playerIds).toContain('hist_nt_zwiad_podsluch');
      expect(aiIds.some((id) => CARD_DEFINITIONS.find((card) => card.id === id)?.poolGroup === aiFaction && CARD_DEFINITIONS.find((card) => card.id === id)?.artillery)).toBe(true);
      expect(aiIds.some((id) => CARD_DEFINITIONS.find((card) => card.id === id)?.poolGroup === aiFaction && CARD_DEFINITIONS.find((card) => card.id === id)?.logistics)).toBe(true);
      expect(aiIds.some((id) => CARD_DEFINITIONS.find((card) => card.id === id)?.poolGroup === aiFaction && CARD_DEFINITIONS.find((card) => card.id === id)?.hiddenOrder)).toBe(true);
      expect(aiIds).toContain('hist_nt_tabor_wojenny');
      expect(aiIds).toContain('hist_nt_zwiad_podsluch');
    }
  });

  it('includes faction fortifications and Wóz z beczkami prochu in even-seeded quick battles within the 5-card limit', () => {
    const expectedFortifications = {
      poland: 'hist_pl_jasna_gora',
      france: 'hist_fr_linie_vaubana',
      spain: 'hist_es_tercio_szyk',
      ottoman: 'hist_os_tabor_janczarski',
    } as const;
    for (const faction of playableFactions) {
      const aiFaction = playableFactions[(playableFactions.indexOf(faction) + 1) % playableFactions.length];
      const state = createStandardBattleState(102, { playerFactionId: faction, aiFactionId: aiFaction, terrainId: 'plain' });
      const playerIds = [...state.sides.player.hand, ...state.sides.player.deck].map((card) => card.definitionId);
      const aiIds = [...state.sides.ai.hand, ...state.sides.ai.deck].map((card) => card.definitionId);
      expect(playerIds).toContain(expectedFortifications[faction]);
      expect(playerIds).toContain('hist_nt_woz_beczki_prochu');
      expect(playerIds).toContain('hist_nt_zwiad_podsluch');
      expect(aiIds).toContain(expectedFortifications[aiFaction]);
      expect(aiIds).toContain('hist_nt_woz_beczki_prochu');
      expect(aiIds).toContain('hist_nt_zwiad_podsluch');
    }
  });

  it('creates seeded, legacy-sized opening decks for every playable faction', () => {
    for (const [index, playerFactionId] of playableFactions.entries()) {
      const aiFactionId =
        playableFactions[(index + 1) % playableFactions.length];
      const state = createStandardBattleState(42, {
        playerFactionId,
        aiFactionId,
        terrainId: 'plain',
      });

      for (const side of Object.values(state.sides)) {
        expect(side.hand).toHaveLength(10);
        expect(side.hand.length + side.deck.length).toBe(20);
        expect(new Set([...side.hand, ...side.deck].map((card) => card.uid)).size)
          .toBe(20);
      }
    }
  });

  it('uses seeded legacy defaults reproducibly', () => {
    const first = createStandardBattleState(701);
    const replay = createStandardBattleState(701);

    expect(replay).toEqual(first);
    expect(first.sides.player.factionId).toBe('poland');
    expect(first.sides.ai.factionId).not.toBe('poland');
    expect(first.round).toBe(1);
    expect(first.phase).toBe('MULLIGAN');
  });

  it('lets the player exchange at most two opening cards from their own deck before round one', () => {
    const state = createStandardBattleState(705, {
      playerFactionId: 'poland',
      aiFactionId: 'france',
      terrainId: 'plain',
    });
    const returned = state.sides.player.hand[0];
    const replacement = state.sides.player.deck.at(-1);
    if (!returned || !replacement) throw new Error('Expected player hand and deck cards');

    expect(getMulliganLimit(state)).toBe(2);
    const finished = applyBattleAction(state, {
      type: 'FINISH_MULLIGAN',
      actor: 'player',
      swapHandCardUids: [returned.uid],
    });
    expect(finished.state.phase).toBe('RECON');
    expect(finished.state.sides.player.hand[0]?.uid).toBe(replacement.uid);
    expect(finished.state.sides.player.deck.map((card) => card.uid)).toContain(returned.uid);
    expect(finished.state.sides.ai.hand.map((card) => card.uid)).toEqual(
      state.sides.ai.hand.map((card) => card.uid),
    );
    expect(finished.events).toContainEqual({
      type: 'mulligan-finished',
      actor: 'player',
      swapped: 1,
    });
  });

  it('rejects mulligan picks beyond the limit and cards outside the player hand', () => {
    const state = createStandardBattleState(706, {
      playerFactionId: 'poland',
      aiFactionId: 'france',
      terrainId: 'plain',
    });
    const picks = state.sides.player.hand.slice(0, 3).map((card) => card.uid);
    const enemyCard = state.sides.ai.hand[0];
    if (!enemyCard) throw new Error('Expected an AI card');

    expect(() => applyBattleAction(state, {
      type: 'FINISH_MULLIGAN', actor: 'player', swapHandCardUids: picks,
    })).toThrow('Invalid mulligan selection');
    expect(() => applyBattleAction(state, {
      type: 'FINISH_MULLIGAN', actor: 'player', swapHandCardUids: [enemyCard.uid],
    })).toThrow('Mulligan cards must come from the player hand and deck');
  });

  it('creates campaign battle decks at each army size', () => {
    const state = createStandardBattleState(702, {
      playerFactionId: 'poland',
      aiFactionId: 'barbarian',
      terrainId: 'fortress',
      playerDeckSize: 14,
      aiDeckSize: 10,
    });

    expect(state.sides.player.hand).toHaveLength(7);
    expect(state.sides.player.hand.length + state.sides.player.deck.length).toBe(14);
    expect(state.sides.ai.hand).toHaveLength(6);
    expect(state.sides.ai.hand.length + state.sides.ai.deck.length).toBe(10);
  });

  it('keeps attacker and defender deck sizes attached to their roles for either player side', () => {
    const battle = {
      attackerFactionId: 'barbarian',
      defenderFactionId: 'poland',
      attackerArmyId: 'barbarian-1',
      fromProvinceId: 'wied',
      targetProvinceId: 'krak',
      terrainId: 'plain',
      attackerLeaderId: 'br_l1',
      defenderLeaderId: 'pl_l1',
      attackerDeckSize: 18,
      defenderDeckSize: 12,
      defenderHasArmy: true,
    } as const;
    const swaps = { faction: ['hist_pl_lisowczycy'], neutral: [] };

    expect(createCampaignBattleOptions(battle, 'barbarian', swaps)).toMatchObject({
      playerFactionId: 'barbarian',
      aiFactionId: 'poland',
      playerDeckSize: 18,
      aiDeckSize: 12,
      playerHistoricalSwaps: swaps,
    });
    expect(createCampaignBattleOptions(battle, 'poland', swaps)).toMatchObject({
      playerFactionId: 'poland',
      aiFactionId: 'barbarian',
      playerDeckSize: 12,
      aiDeckSize: 18,
      playerHistoricalSwaps: swaps,
    });
  });

  it('replaces up to three faction and two neutral cards without resizing a deck', () => {
    const state = createStandardBattleState(703, {
      playerFactionId: 'poland',
      aiFactionId: 'france',
      terrainId: 'plain',
      playerHistoricalSwaps: {
        faction: ['hist_pl_lisowczycy'],
        neutral: ['hist_nt_dzik'],
      },
    });
    const playerDeck = [...state.sides.player.hand, ...state.sides.player.deck];

    expect(playerDeck).toHaveLength(20);
    expect(playerDeck.map((card) => card.definitionId)).toContain(
      'hist_pl_lisowczycy',
    );
    expect(playerDeck.map((card) => card.definitionId)).toContain('hist_nt_dzik');
    expect(
      [...state.sides.ai.hand, ...state.sides.ai.deck].some((card) =>
        card.definitionId.startsWith('hist_'),
      ),
    ).toBe(true);
  });

  it('omits heroes from garrison defenders without changing deck size', () => {
    const state = createStandardBattleState(704, {
      playerFactionId: 'poland',
      aiFactionId: 'france',
      terrainId: 'plain',
      playerDeckSize: 14,
      playerNoHeroes: true,
    });
    const playerCards = [...state.sides.player.hand, ...state.sides.player.deck];

    expect(playerCards).toHaveLength(14);
    expect(
      playerCards.some(
        (card) =>
          CARD_DEFINITIONS.find((item) => item.id === card.definitionId)?.hero,
      ),
    ).toBe(false);
  });

  it.each([
    ['spring', 'sp_fog'],
    ['summer', 'sp_scorch'],
    ['autumn', 'sp_rain'],
    ['winter', 'sp_frost'],
  ] as const)(
    'keeps the %s card in small campaign decks',
    (season, seasonCardId) => {
      for (let seed = 912; seed < 921; seed += 1) {
        const state = createStandardBattleState(seed, {
          playerFactionId: 'france',
          aiFactionId: 'barbarian',
          terrainId: 'plain',
          playerDeckSize: 10,
          aiDeckSize: 10,
          season,
        });

        for (const side of Object.values(state.sides)) {
          expect(
            [...side.hand, ...side.deck].some(
              (card) => card.definitionId === seasonCardId,
            ),
          ).toBe(true);
        }
      }
    },
  );
});
