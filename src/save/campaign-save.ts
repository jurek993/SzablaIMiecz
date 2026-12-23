import { z } from 'zod';
import { CARD_DEFINITIONS } from '../content/cards';
import type { BattleState, CardInstance } from '../game/battle';
import {
  createStarterHistoricalUnlocks,
  CampaignStateSchema,
  type CampaignState,
} from '../game/campaign';

export const CAMPAIGN_SAVE_KEY = 'szabla-i-muszkiet.campaign';
export const BATTLE_SAVE_KEY = 'szabla-i-muszkiet.battle';
const saveSchema = (version: 1 | 2 | 3 | 4 | 5 | 6 | 7) => z.object({ version: z.literal(version), savedAt: z.number().int().nonnegative(), campaign: CampaignStateSchema, battleState: z.unknown().optional() }).strict();
const CampaignSaveV1Schema = saveSchema(1);
const CampaignSaveV2Schema = saveSchema(2);
const CampaignSaveV3Schema = saveSchema(3);
const CampaignSaveV4Schema = saveSchema(4);
const CampaignSaveV5Schema = saveSchema(5);
const CampaignSaveV6Schema = saveSchema(6);
const CampaignSaveV7Schema = saveSchema(7);
export type CampaignSaveV1 = z.infer<typeof CampaignSaveV1Schema>;
export type CampaignSaveV2 = z.infer<typeof CampaignSaveV2Schema>;
export type CampaignSaveV3 = z.infer<typeof CampaignSaveV3Schema>;
export type CampaignSaveV5 = z.infer<typeof CampaignSaveV5Schema>;
export type CampaignSaveV6 = z.infer<typeof CampaignSaveV6Schema>;
export type CampaignSaveV7 = z.infer<typeof CampaignSaveV7Schema>;
export interface CampaignStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem?(key: string): void; }

function migrateBattleState(value: unknown): BattleState | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const state = value as Record<string, unknown>;
  if (!state.sides || typeof state.sides !== 'object') return undefined;
  const sides = Object.fromEntries(Object.entries(state.sides as Record<string, Record<string, unknown>>).map(([id, side]) => {
    const normalizeCards = (cards: unknown) => Array.isArray(cards) ? cards.map((instance) => {
      const card = instance as CardInstance;
      const definition = CARD_DEFINITIONS.find((item) => item.id === card.definitionId);
      let normalized: CardInstance = definition?.artillery ? { ...card, charges: card.charges ?? definition.charges } : { ...card };
      if (definition?.mercenary) {
        normalized = {
          ...normalized,
          ...(card.loyaltyTestedThisRound === true ? { loyaltyTestedThisRound: true } : {}),
          ...(card.wavering === true ? { wavering: true } : {}),
          ...(card.fledThisRound === true ? { fledThisRound: true } : {}),
        };
      }
      return normalized;
    }) : cards;
    const board = side.board && typeof side.board === 'object' ? Object.fromEntries(Object.entries(side.board as Record<string, unknown>).map(([row, cards]) => [row, normalizeCards(cards)])) : side.board;
    const reserveSource = side.reserve && typeof side.reserve === 'object' ? side.reserve as Record<string, unknown> : null;
    const normalizedReserve = reserveSource ? normalizeCards([reserveSource.card]) : null;
    const reserve = reserveSource ? { ...reserveSource, card: Array.isArray(normalizedReserve) ? normalizedReserve[0] : reserveSource.card } : side.reserve;
    const fortSource = side.fortification && typeof side.fortification === 'object' ? side.fortification as Record<string, unknown> : null;
    const fortification = fortSource && typeof fortSource.uid === 'string' && typeof fortSource.definitionId === 'string' && typeof fortSource.defense === 'number' && typeof fortSource.maxDefense === 'number'
      ? {
          uid: fortSource.uid,
          definitionId: fortSource.definitionId,
          defense: fortSource.defense,
          maxDefense: fortSource.maxDefense,
          playedRound: typeof fortSource.playedRound === 'number' ? fortSource.playedRound : 1,
        }
      : null;
    const fortificationDestroyed = side.fortificationDestroyed === true;
    const orderSource = side.hiddenOrder && typeof side.hiddenOrder === 'object' ? side.hiddenOrder as Record<string, unknown> : null;
    const normalizedOrderCard = orderSource && orderSource.sourceCard ? normalizeCards([orderSource.sourceCard]) : null;
    const hiddenOrder = orderSource && typeof orderSource.uid === 'string' && typeof orderSource.definitionId === 'string' && typeof orderSource.counter === 'number' && typeof orderSource.durability === 'number'
      ? {
          uid: orderSource.uid,
          definitionId: orderSource.definitionId,
          isBluff: orderSource.isBluff === true,
          counter: orderSource.counter,
          durability: orderSource.durability,
          maxDurability: typeof orderSource.maxDurability === 'number' ? orderSource.maxDurability : 3,
          revealedToOpponent: orderSource.revealedToOpponent === true,
          sourceCard: Array.isArray(normalizedOrderCard) && normalizedOrderCard[0]
            ? normalizedOrderCard[0]
            : { uid: orderSource.uid, definitionId: orderSource.definitionId, damage: 0, bonus: 0 },
        }
      : null;
    const rowBonusSource = side.rowBonus && typeof side.rowBonus === 'object' ? side.rowBonus as Record<string, unknown> : null;
    const rowBonus = {
      close: typeof rowBonusSource?.close === 'number' ? rowBonusSource.close : 0,
      ranged: typeof rowBonusSource?.ranged === 'number' ? rowBonusSource.ranged : 0,
      siege: typeof rowBonusSource?.siege === 'number' ? rowBonusSource.siege : 0,
    };
    return [id, { ...side, powder: typeof side.powder === 'number' ? side.powder : 1, artilleryShotUsedRound: side.artilleryShotUsedRound === true, rowBonus, hand: normalizeCards(side.hand), deck: normalizeCards(side.deck), grave: normalizeCards(side.grave), board, reserve, fortification, fortificationDestroyed, hiddenOrder }];
  }));
  const hasReconFlag = typeof state.recon === 'boolean';
  const recon = hasReconFlag ? state.recon : false;
  const nextStarter =
    state.nextStarter === 'ai' || state.nextStarter === 'player'
      ? state.nextStarter
      : 'player';
  const roundStartersRaw =
    state.roundStarters && typeof state.roundStarters === 'object'
      ? (state.roundStarters as Record<string, unknown>)
      : null;
  const roundStarters: Partial<Record<number, 'player' | 'ai'>> = {};
  if (roundStartersRaw) {
    for (const [key, starter] of Object.entries(roundStartersRaw)) {
      const roundNum = Number(key);
      if (
        Number.isInteger(roundNum) &&
        roundNum >= 1 &&
        (starter === 'player' || starter === 'ai')
      ) {
        roundStarters[roundNum] = starter;
      }
    }
  } else {
    roundStarters[1] = hasReconFlag ? nextStarter : 'player';
  }
  const reconResult =
    state.reconResult && typeof state.reconResult === 'object'
      ? state.reconResult
      : null;
  const reconPendingBids =
    state.reconPendingBids && typeof state.reconPendingBids === 'object'
      ? state.reconPendingBids
      : {};
  const roundStartReason =
    state.roundStartReason === 'default' ||
    state.roundStartReason === 'recon' ||
    state.roundStartReason === 'defender' ||
    state.roundStartReason === 'prev-winner' ||
    state.roundStartReason === 'prev-draw'
      ? state.roundStartReason
      : 'default';
  return {
    ...state,
    nextStarter,
    recon,
    reconPendingBids,
    reconResult,
    roundStarters,
    roundStartReason,
    pendingFortificationRetaliation: state.pendingFortificationRetaliation ?? null,
    pendingHiddenOrderActivation: state.pendingHiddenOrderActivation ?? null,
    sides,
  } as unknown as BattleState;
}
function migrateCampaign(savedAt: number, campaign: CampaignState, battleState?: unknown): CampaignSaveV7 {
  const hasHistoricalUnlocks = campaign.historicalUnlocks.faction.length > 0 || campaign.historicalUnlocks.neutral.length > 0;
  const migratedBattleState = migrateBattleState(battleState);
  return CampaignSaveV7Schema.parse({ version: 7, savedAt, campaign: { ...campaign, historicalUnlocks: hasHistoricalUnlocks ? campaign.historicalUnlocks : createStarterHistoricalUnlocks(campaign.playerFactionId), historicalSwaps: campaign.historicalSwaps, pendingReward: campaign.pendingReward, lastBattleReport: campaign.lastBattleReport }, ...(migratedBattleState ? { battleState: migratedBattleState } : {}) });
}
export function parseCampaignSave(serialized: string): CampaignSaveV7 {
  const parsed: unknown = JSON.parse(serialized);
  const header = z.object({ version: z.number().int() }).passthrough().parse(parsed);
  if (header.version === 7) { const save = CampaignSaveV7Schema.parse(parsed); return migrateCampaign(save.savedAt, save.campaign, save.battleState); }
  if (header.version === 6) { const save = CampaignSaveV6Schema.parse(parsed); return migrateCampaign(save.savedAt, save.campaign, save.battleState); }
  if (header.version === 5) { const save = CampaignSaveV5Schema.parse(parsed); return migrateCampaign(save.savedAt, save.campaign, save.battleState); }
  if (header.version === 1) { const save = CampaignSaveV1Schema.parse(parsed); return migrateCampaign(save.savedAt, save.campaign, save.battleState); }
  if (header.version === 2) { const save = CampaignSaveV2Schema.parse(parsed); return migrateCampaign(save.savedAt, save.campaign, save.battleState); }
  if (header.version === 3) { const save = CampaignSaveV3Schema.parse(parsed); return migrateCampaign(save.savedAt, { ...save.campaign, lastBattleReport: null }, save.battleState); }
  if (header.version === 4) { const save = CampaignSaveV4Schema.parse(parsed); return migrateCampaign(save.savedAt, save.campaign, save.battleState); }
  throw new RangeError(`Unsupported campaign save version: ${header.version}`);
}
export function saveCampaign(storage: CampaignStorage, campaign: CampaignState, savedAt = Date.now(), battleState?: BattleState): void {
  const save = CampaignSaveV7Schema.parse({ version: 7, savedAt, campaign, ...(battleState ? { battleState } : {}) });
  storage.setItem(CAMPAIGN_SAVE_KEY, JSON.stringify(save));
}
export function loadCampaign(storage: CampaignStorage): CampaignState | null {
  const serialized = storage.getItem(CAMPAIGN_SAVE_KEY);
  return serialized === null ? null : parseCampaignSave(serialized).campaign;
}
export function saveBattleState(storage: CampaignStorage, battle: BattleState): void {
  storage.setItem(BATTLE_SAVE_KEY, JSON.stringify(battle));
}
export function clearBattleState(storage: CampaignStorage): void {
  storage.removeItem?.(BATTLE_SAVE_KEY);
}
export function loadBattleState(storage: CampaignStorage): BattleState | null {
  const serialized = storage.getItem(BATTLE_SAVE_KEY);
  return serialized === null ? null : migrateBattleState(JSON.parse(serialized)) ?? null;
}
