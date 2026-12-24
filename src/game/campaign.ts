import { z } from 'zod';
import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import {
  CampaignFactionIdSchema,
  CAMPAIGN_EDGES,
  CAMPAIGN_PROVINCES,
  type CampaignProvince,
  type CampaignRelief,
} from '../content/campaign';
import { REGIONAL_EVENTS } from '../content/regional-events';
import { nextRandom, shuffleWithSeed } from './rng';

export type CampaignFactionId = z.infer<typeof CampaignFactionIdSchema>;
export type CampaignPlayableFactionId = Exclude<
  CampaignFactionId,
  'barbarian'
>;
export type CampaignSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type CampaignDifficulty = 'easy' | 'normal' | 'hard' | 'legend';
export type CampaignStartMode = 'historical' | 'random';

export interface CampaignArmy {
  id: string;
  provinceId: string;
  leaderIndex: number;
  fresh: boolean;
  deckSize: number;
  /** Maksymalny rozmiar talii (powiększany za punkty zwycięstwa). */
  maxDeckSize: number;
  /** Karty dokupione za PW — zawsze wchodzą do talii bitewnej. */
  purchasedCards: string[];
  /** Rok ostatniego zakupu karty (limit 1 karty na armię rocznie). */
  lastCardPurchaseYear: number;
  movedThisTurn: boolean;
  /** Punkty ruchu pozostałe w tym roku (teren kosztuje 1–3). */
  movementPointsLeft: number;
  moveStreak: number;
}

export interface CampaignSiege {
  attackerFactionId: CampaignFactionId;
  armyId: string;
  targetProvinceId: string;
  turns: number;
}

export interface CampaignHistoricalSwaps {
  faction: string[];
  neutral: string[];
}

export interface CampaignBattleArmyLoss {
  factionId: CampaignFactionId;
  armyId: string;
  cardsLost: number;
  deckSize: number;
  retreatProvinceId?: string;
}

export interface CampaignBattleReport {
  winner: CampaignFactionId | 'draw';
  losses: CampaignBattleArmyLoss[];
}

export interface CreateCampaignOptions {
  playerFactionId?: CampaignPlayableFactionId;
  difficulty?: CampaignDifficulty;
  startMode?: CampaignStartMode;
  startingSeason?: CampaignSeason;
  leaderIndex?: number;
  /** Długość gry w latach; 0 = bez limitu (tylko podbój całości). */
  gameLengthYears?: number;
}

/** Stolice nacji — główne źródło punktów zwycięstwa. */
/** Karty kampanijne zdobywane za podbój stolicy (tylko kampania). */
export const CAMPAIGN_SPECIAL_CARDS: Record<CampaignPlayableFactionId, string> = {
  poland: 'camp_pl_zagloba',
  france: 'camp_fr_zelazna_maska',
  spain: 'camp_es_szkieletor',
  ottoman: 'camp_os_kebab',
};

export const CAMPAIGN_CAPITALS: Record<CampaignPlayableFactionId, string> = {
  poland: 'wars',
  france: 'pary',
  spain: 'madr',
  ottoman: 'stam',
};

/**
 * Ekonomia punktów zwycięstwa (PW). PW są jednocześnie walutą i wynikiem:
 * wydawanie wzmacnia armię, ale obniża wynik końcowy — jak w grach
 * planszowych typu area control.
 */
export const CAMPAIGN_ECONOMY = {
  startingPoints: 6,
  /** Wyrównanie startu wg położenia na mapie (symulacje balansu). */
  startingBonus: { poland: 8, france: 12, spain: 0, ottoman: 2 },
  capitalIncome: 4,
  /** Dochód stolicy wg położenia: bezpieczne narożniki zarabiają mniej. */
  capitalIncomeByFaction: { poland: 6, france: 6, spain: 1, ottoman: 4 },
  provinceIncome: 1,
  /** Premia imperium: +1 PW za każde pełne 6 prowincji. */
  empireBonusPer: 6,
  enlargeDeckCost: 7,
  enlargeDeckCards: 2,
  maxDeckSize: 26,
  newArmyCost: 20,
  newArmyDeckSize: 12,
  startingDeckSize: 14,
  garrisonDeckSize: 10,
  maxArmies: 3,
  conquestPoints: 3,
  defensePoints: 2,
  defeatPoints: -2,
  capitalCapturePoints: 4,
} as const;


export interface CampaignBattle {
  attackerFactionId: CampaignFactionId;
  defenderFactionId: CampaignFactionId;
  attackerArmyId: string;
  fromProvinceId: string;
  targetProvinceId: string;
  terrainId: CampaignProvince['terrain'];
  attackerLeaderId: string;
  defenderLeaderId: string;
  attackerDeckSize: number;
  defenderDeckSize: number;
  defenderHasArmy: boolean;
  attackerExtraCards?: string[];
  defenderExtraCards?: string[];
  /** Kara/bonus siły kart z plag i cudów regionalnych. */
  attackerPowerDelta?: number;
  defenderPowerDelta?: number;
}

export type CampaignMoveResult =
  | { type: 'moved'; state: CampaignState }
  | { type: 'battle'; state: CampaignState; battle: CampaignBattle };

const CampaignArmySchema = z
  .object({
    id: z.string().min(1),
    provinceId: z.string().min(1),
    leaderIndex: z.number().int().nonnegative(),
    fresh: z.boolean(),
    deckSize: z.number().int().min(10).max(26),
    maxDeckSize: z.number().int().min(10).max(26).default(20),
    purchasedCards: z.array(z.string().min(1)).max(12).default([]),
    lastCardPurchaseYear: z.number().int().min(0).default(0),
    movedThisTurn: z.boolean(),
    // Default migruje zapisy sprzed punktów ruchu.
    movementPointsLeft: z.number().int().min(0).max(3).default(3),
    moveStreak: z.number().int().nonnegative(),
  })
  .strict();
const CampaignPlayableFactionIdSchema = z.enum([
  'poland',
  'france',
  'spain',
  'ottoman',
]);
const CampaignSeasonSchema = z.enum([
  'spring',
  'summer',
  'autumn',
  'winter',
]);
const CampaignDifficultySchema = z.enum(['easy', 'normal', 'hard', 'legend']);
const CampaignStartModeSchema = z.enum(['historical', 'random']);
const CampaignArmiesSchema = z
  .object({
    poland: z.array(CampaignArmySchema),
    france: z.array(CampaignArmySchema),
    spain: z.array(CampaignArmySchema),
    ottoman: z.array(CampaignArmySchema),
    barbarian: z.array(CampaignArmySchema),
  })
  .strict();
const CampaignSiegeSchema = z
  .object({
    attackerFactionId: CampaignFactionIdSchema,
    armyId: z.string().min(1),
    targetProvinceId: z.string().min(1),
    turns: z.number().int().min(1),
  })
  .strict();
const CampaignHistoricalUnlocksSchema = z
  .object({
    faction: z.array(z.string().min(1)),
    neutral: z.array(z.string().min(1)),
  })
  .strict();
const CampaignPendingRewardSchema = z
  .object({
    provinceId: z.string().min(1),
    cardIds: z.array(z.string().min(1)).min(1).max(3),
  })
  .strict();
const historicalCards = CARD_DEFINITIONS.filter(
  (card) => card.source === 'historical',
);
const historicalCardById = new Map(
  historicalCards.map((card) => [card.id, card]),
);

export type HistoricalSwapLimitViolation =
  | 'artillery_total'
  | 'artillery_faction'
  | 'logistics_total'
  | 'logistics_faction'
  | 'fortification_total'
  | 'mercenary_total'
  | 'mercenary_faction'
  | 'hidden_order_total'
  | 'hidden_order_counter_total'
  | 'combined_total';

export interface HistoricalSwapLimitResult {
  valid: boolean;
  violation?: HistoricalSwapLimitViolation;
  message?: string;
}

export const HISTORICAL_SWAP_LIMIT_MESSAGE =
  'A deck may contain at most two artillery and two logistics cards, at most two mercenary cards, at most one fortification card, at most one hidden order card, at most one Zwiad i podsłuch card, at most one faction card of each type, and at most five cards of new types combined';

export function validateHistoricalSwapLimits(
  factionId: string,
  swaps: { faction: readonly string[]; neutral: readonly string[] },
): HistoricalSwapLimitResult {
  const allIds = [...swaps.faction, ...swaps.neutral];
  const artilleryCards = allIds
    .map((id) => historicalCardById.get(id))
    .filter((card) => card?.artillery === true);
  const factionArtillery = artilleryCards.filter(
    (card) => card?.poolGroup === factionId,
  );
  const logisticsCards = allIds
    .map((id) => historicalCardById.get(id))
    .filter((card) => card?.logistics === true);
  const factionLogistics = logisticsCards.filter(
    (card) => card?.poolGroup === factionId,
  );
  const fortificationCards = allIds
    .map((id) => historicalCardById.get(id))
    .filter((card) => card?.fortification === true);
  const mercenaryCards = allIds
    .map((id) => historicalCardById.get(id))
    .filter((card) => card?.mercenary === true);
  const factionMercenaries = mercenaryCards.filter(
    (card) => card?.poolGroup === factionId,
  );
  const hiddenOrderCards = allIds
    .map((id) => historicalCardById.get(id))
    .filter((card) => card?.hiddenOrder === true);
  const hiddenOrderCounterCards = allIds
    .map((id) => historicalCardById.get(id))
    .filter((card) => card?.hiddenOrderCounter === true);

  if (factionArtillery.length > 1) {
    return {
      valid: false,
      violation: 'artillery_faction',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  if (artilleryCards.length > 2) {
    return {
      valid: false,
      violation: 'artillery_total',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  if (factionLogistics.length > 1) {
    return {
      valid: false,
      violation: 'logistics_faction',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  if (logisticsCards.length > 2) {
    return {
      valid: false,
      violation: 'logistics_total',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  if (fortificationCards.length > 1) {
    return {
      valid: false,
      violation: 'fortification_total',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  if (factionMercenaries.length > 1) {
    return {
      valid: false,
      violation: 'mercenary_faction',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  if (mercenaryCards.length > 2) {
    return {
      valid: false,
      violation: 'mercenary_total',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  if (hiddenOrderCards.length > 1) {
    return {
      valid: false,
      violation: 'hidden_order_total',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  if (hiddenOrderCounterCards.length > 1) {
    return {
      valid: false,
      violation: 'hidden_order_counter_total',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  if (
    artilleryCards.length +
      logisticsCards.length +
      fortificationCards.length +
      mercenaryCards.length +
      hiddenOrderCards.length +
      hiddenOrderCounterCards.length >
    5
  ) {
    return {
      valid: false,
      violation: 'combined_total',
      message: HISTORICAL_SWAP_LIMIT_MESSAGE,
    };
  }
  return { valid: true };
}

export const CampaignStateSchema = z
  .object({
    seed: z.number().int().min(0).max(0xffff_ffff),
    rngState: z.number().int().min(0).max(0xffff_ffff),
    playerFactionId: CampaignPlayableFactionIdSchema,
    difficulty: CampaignDifficultySchema,
    startMode: CampaignStartModeSchema,
    startingSeason: CampaignSeasonSchema,
    season: CampaignSeasonSchema,
    year: z.number().int().min(1650),
    turn: z.number().int().min(1),
    ownership: z.record(z.string(), CampaignFactionIdSchema),
    conquests: z.partialRecord(
      CampaignFactionIdSchema,
      z.number().int().nonnegative(),
    ),
    armies: CampaignArmiesSchema,
    sieges: z.array(CampaignSiegeSchema).default([]),
    garrisonDeck: z.record(z.string(), z.number().int().min(10).max(20)).default({}),
    historicalUnlocks: CampaignHistoricalUnlocksSchema.default({
      faction: [],
      neutral: [],
    }),
    historicalSwaps: CampaignHistoricalUnlocksSchema.default({
      faction: [],
      neutral: [],
    }),
    pendingReward: CampaignPendingRewardSchema.nullable().default(null),
    lastBattleReport: z
      .object({
        winner: z.union([CampaignFactionIdSchema, z.literal('draw')]),
        losses: z.array(
          z.object({
            factionId: CampaignFactionIdSchema,
            armyId: z.string().min(1),
            cardsLost: z.number().int().nonnegative(),
            deckSize: z.number().int().min(10).max(26),
            retreatProvinceId: z.string().min(1).optional(),
          }).strict(),
        ),
      })
      .strict()
      .nullable()
      .default(null),
    selectedArmyId: z.string().min(1).nullable(),
    // Dziennik wydarzeń kampanii; default migruje stare zapisy.
    eventLog: z
      .array(
        z
          .object({
            year: z.number().int().min(1650),
            text: z.string().min(1).max(240),
          })
          .strict(),
      )
      .max(80)
      .default([]),
    // Rozejmy gracza z frakcjami: frakcja -> ile lat jeszcze obowiązuje.
    // Default {} migruje stare zapisy sprzed dyplomacji.
    truces: z
      .partialRecord(
        CampaignPlayableFactionIdSchema,
        z.number().int().min(1).max(10),
      )
      .default({}),
    // Ekonomia: punkty zwycięstwa nacji grywalnych (waluta i wynik).
    victoryPoints: z
      .partialRecord(CampaignPlayableFactionIdSchema, z.number().int())
      .default({}),
    gameLengthYears: z.number().int().min(0).max(200).default(20),
    campaignWinner: CampaignPlayableFactionIdSchema.nullable().default(null),
    // Aktywne plagi i cuda regionalne; default migruje stare zapisy.
    // Bieżące stolice nacji (po utracie wyznaczana nowa) i rok przejęcia
    // każdej prowincji; defaulty migrują stare zapisy.
    capitals: z
      .partialRecord(CampaignPlayableFactionIdSchema, z.string().min(1))
      .default({}),
    ownershipSince: z
      .record(z.string(), z.number().int().min(1650))
      .default({}),
    regionalEffects: z
      .array(
        z
          .object({
            id: z.string().min(1),
            kind: z.enum(['plague', 'wonder']),
            name: z.string().min(1),
            provinceIds: z.array(z.string().min(1)).min(1),
            untilYear: z.number().int().min(1650),
            powerDelta: z.number().int().min(-2).max(2),
          })
          .strict(),
      )
      .default([]),
    isOver: z.boolean(),
  })
  .strict()
  .superRefine((state, context) => {
    const provinceIds = new Set(CAMPAIGN_PROVINCES.map(({ id }) => id));
    const ownershipIds = Object.keys(state.ownership);
    if (
      ownershipIds.length !== provinceIds.size ||
      ownershipIds.some((id) => !provinceIds.has(id))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['ownership'],
        message: 'Campaign ownership must include every known province once',
      });
    }

    const armyIds = new Set<string>();
    for (const [factionId, armies] of Object.entries(state.armies)) {
      const faction = FACTION_DEFINITIONS.find(
        (candidate) => candidate.id === factionId,
      );
      for (const [index, army] of armies.entries()) {
        if (!provinceIds.has(army.provinceId)) {
          context.addIssue({
            code: 'custom',
            path: ['armies', factionId, index, 'provinceId'],
            message: `Unknown campaign province: ${army.provinceId}`,
          });
        }
        if (armyIds.has(army.id)) {
          context.addIssue({
            code: 'custom',
            path: ['armies', factionId, index, 'id'],
            message: `Duplicate campaign army id: ${army.id}`,
          });
        }
        armyIds.add(army.id);
        if (!faction?.leaders[army.leaderIndex]) {
          context.addIssue({
            code: 'custom',
            path: ['armies', factionId, index, 'leaderIndex'],
            message: `Unknown commander index for ${factionId}`,
          });
        }
      }
    }

    if (
      state.selectedArmyId !== null &&
      !armyIds.has(state.selectedArmyId)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['selectedArmyId'],
        message: 'Selected campaign army does not exist',
      });
    }
    for (const [index, siege] of state.sieges.entries()) {
      if (
        state.sieges
          .slice(0, index)
          .some((previous) => previous.armyId === siege.armyId)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['sieges', index, 'armyId'],
          message: `Army is besieging multiple provinces: ${siege.armyId}`,
        });
      }
      if (!provinceIds.has(siege.targetProvinceId)) {
        context.addIssue({
          code: 'custom',
          path: ['sieges', index, 'targetProvinceId'],
          message: `Unknown siege target: ${siege.targetProvinceId}`,
        });
      }
      if (
        !state.armies[siege.attackerFactionId].some(
          (army) => army.id === siege.armyId,
        )
      ) {
        context.addIssue({
          code: 'custom',
          path: ['sieges', index, 'armyId'],
          message: `Unknown besieging army: ${siege.armyId}`,
        });
      }
      if (
        state.ownership[siege.targetProvinceId] === siege.attackerFactionId
      ) {
        context.addIssue({
          code: 'custom',
          path: ['sieges', index, 'targetProvinceId'],
          message: 'A faction cannot besiege its own province',
        });
      }
    }
    for (const provinceId of Object.keys(state.garrisonDeck)) {
      if (!provinceIds.has(provinceId)) {
        context.addIssue({
          code: 'custom',
          path: ['garrisonDeck', provinceId],
          message: `Unknown garrison province: ${provinceId}`,
        });
      }
    }
    if (state.year !== 1649 + state.turn) {
      context.addIssue({
        code: 'custom',
        path: ['year'],
        message: 'Campaign year does not match the turn',
      });
    }
    const seasonOffset = (state.turn - 1) % seasons.length;
    const startSeasonIndex = seasons.indexOf(state.startingSeason);
    const expectedSeason =
      seasons[(startSeasonIndex + seasonOffset) % seasons.length];
    if (state.season !== expectedSeason) {
      context.addIssue({
        code: 'custom',
        path: ['season'],
        message: 'Campaign season does not match the turn',
      });
    }
    const unlockedCards = new Set<string>();
    for (const [poolGroup, cardIds] of [
      [state.playerFactionId, state.historicalUnlocks.faction],
      ['neutral', state.historicalUnlocks.neutral],
    ] as const) {
      for (const [index, cardId] of cardIds.entries()) {
        const card = historicalCardById.get(cardId);
        if (unlockedCards.has(cardId)) {
          context.addIssue({
            code: 'custom',
            path: ['historicalUnlocks', poolGroup, index],
            message: `Duplicate historical card unlock: ${cardId}`,
          });
        }
        if (card?.poolGroup !== poolGroup) {
          context.addIssue({
            code: 'custom',
            path: ['historicalUnlocks', poolGroup, index],
            message: `Invalid historical card for pool ${poolGroup}: ${cardId}`,
          });
        }
        unlockedCards.add(cardId);
      }
    }
    for (const [poolGroup, cardIds, limit] of [
      [state.playerFactionId, state.historicalSwaps.faction, 3],
      ['neutral', state.historicalSwaps.neutral, 2],
    ] as const) {
      const selectedSwapIds = new Set<string>();
      if (cardIds.length > limit) {
        context.addIssue({
          code: 'custom',
          path: ['historicalSwaps', poolGroup],
          message: `Too many historical swaps for pool ${poolGroup}`,
        });
      }
      for (const [index, cardId] of cardIds.entries()) {
        if (selectedSwapIds.has(cardId)) {
          context.addIssue({
            code: 'custom',
            path: ['historicalSwaps', poolGroup, index],
            message: `Duplicate historical swap: ${cardId}`,
          });
        }
        selectedSwapIds.add(cardId);
        if (
          !unlockedCards.has(cardId) ||
          historicalCardById.get(cardId)?.poolGroup !== poolGroup
        ) {
          context.addIssue({
            code: 'custom',
            path: ['historicalSwaps', poolGroup, index],
            message: `Historical card is not unlocked for pool ${poolGroup}: ${cardId}`,
          });
        }
      }
    }
    const swapLimits = validateHistoricalSwapLimits(
      state.playerFactionId,
      state.historicalSwaps,
    );
    if (!swapLimits.valid) {
      context.addIssue({
        code: 'custom',
        path: ['historicalSwaps'],
        message: swapLimits.message ?? HISTORICAL_SWAP_LIMIT_MESSAGE,
      });
    }
    if (state.pendingReward) {
      if (!provinceIds.has(state.pendingReward.provinceId)) {
        context.addIssue({
          code: 'custom',
          path: ['pendingReward', 'provinceId'],
          message: `Unknown reward province: ${state.pendingReward.provinceId}`,
        });
      }
      const rewardIds = new Set<string>();
      for (const [index, cardId] of state.pendingReward.cardIds.entries()) {
        const card = historicalCardById.get(cardId);
        if (
          !card ||
          (card.poolGroup !== state.playerFactionId &&
            card.poolGroup !== 'neutral') ||
          unlockedCards.has(cardId) ||
          rewardIds.has(cardId)
        ) {
          context.addIssue({
            code: 'custom',
            path: ['pendingReward', 'cardIds', index],
            message: `Invalid historical reward card: ${cardId}`,
          });
        }
        rewardIds.add(cardId);
      }
    }
  });

export type CampaignState = z.infer<typeof CampaignStateSchema>;

const playableFactionIds: CampaignPlayableFactionId[] = [
  'poland',
  'france',
  'spain',
  'ottoman',
];
const seasons: CampaignSeason[] = ['spring', 'summer', 'autumn', 'winter'];
const difficulties: CampaignDifficulty[] = [
  'easy',
  'normal',
  'hard',
  'legend',
];
const barbarianArmyStarts = ['wied', 'lond', 'kijo'];
const adjacency = new Map<string, Set<string>>();
for (const [left, right] of CAMPAIGN_EDGES) {
  const leftNeighbors = adjacency.get(left) ?? new Set<string>();
  const rightNeighbors = adjacency.get(right) ?? new Set<string>();
  leftNeighbors.add(right);
  rightNeighbors.add(left);
  adjacency.set(left, leftNeighbors);
  adjacency.set(right, rightNeighbors);
}

export function createStarterHistoricalUnlocks(
  playerFactionId: CampaignPlayableFactionId,
): { faction: string[]; neutral: string[] } {
  const factionCards = historicalCards
    .filter((card) => card.poolGroup === playerFactionId)
    .slice(0, 2)
    .map((card) => card.id);
  const neutralCards = ['hist_nt_kozacy_zap', 'hist_nt_dzik'];
  if (
    factionCards.length !== 2 ||
    neutralCards.some((cardId) => historicalCardById.get(cardId)?.poolGroup !== 'neutral')
  ) {
    throw new RangeError('Could not resolve starter historical card unlocks');
  }
  return { faction: factionCards, neutral: neutralCards };
}

function assertSeed(seed: number): void {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError('Campaign seed must be an unsigned 32-bit integer');
  }
}

function assertNoPendingReward(state: CampaignState): void {
  if (state.pendingReward) {
    throw new RangeError('Choose a campaign reward before continuing');
  }
}

function validateOptions(options: CreateCampaignOptions): void {
  if (!playableFactionIds.includes(options.playerFactionId ?? 'poland')) {
    throw new RangeError(
      `Unknown playable campaign faction: ${options.playerFactionId}`,
    );
  }
  if (!difficulties.includes(options.difficulty ?? 'normal')) {
    throw new RangeError(`Unknown campaign difficulty: ${options.difficulty}`);
  }
  if (!seasons.includes(options.startingSeason ?? 'spring')) {
    throw new RangeError(`Unknown campaign season: ${options.startingSeason}`);
  }
  if (
    options.startMode !== undefined &&
    options.startMode !== 'historical' &&
    options.startMode !== 'random'
  ) {
    throw new RangeError(`Unknown campaign start mode: ${options.startMode}`);
  }

  const faction = FACTION_DEFINITIONS.find(
    (candidate) => candidate.id === (options.playerFactionId ?? 'poland'),
  );
  if (
    !faction ||
    !Number.isInteger(options.leaderIndex ?? 0) ||
    (options.leaderIndex ?? 0) < 0 ||
    (options.leaderIndex ?? 0) >= faction.leaders.length
  ) {
    throw new RangeError(
      `Unknown campaign commander index: ${options.leaderIndex ?? 0}`,
    );
  }
}

function createOwnership(
  startMode: CampaignStartMode,
  seed: number,
): { ownership: Record<string, CampaignFactionId>; rngState: number } {
  if (startMode === 'historical') {
    return {
      ownership: Object.fromEntries(
        CAMPAIGN_PROVINCES.map((province) => [
          province.id,
          province.initialOwner,
        ]),
      ) as Record<string, CampaignFactionId>,
      rngState: seed,
    };
  }

  const shuffled = shuffleWithSeed(
    CAMPAIGN_PROVINCES.map(({ id }) => id),
    seed,
  );
  const ownership = Object.fromEntries(
    shuffled.items.map((provinceId) => [provinceId, 'barbarian']),
  ) as Record<string, CampaignFactionId>;
  shuffled.items.slice(0, 20).forEach((provinceId, index) => {
    const factionId = playableFactionIds[index % playableFactionIds.length];
    if (!factionId) throw new RangeError('Campaign faction assignment failed');
    ownership[provinceId] = factionId;
  });
  return { ownership, rngState: shuffled.nextState };
}

function findProvince(
  provinces: readonly CampaignProvince[],
  provinceId: string,
): CampaignProvince {
  const province = provinces.find((candidate) => candidate.id === provinceId);
  if (!province) {
    throw new RangeError(`Unknown campaign province: ${provinceId}`);
  }
  return province;
}

function createArmy(
  factionId: CampaignFactionId,
  provinceId: string,
  leaderIndex: number,
  index: number,
): CampaignArmy {
  return {
    id: `${factionId}-${index + 1}`,
    provinceId,
    leaderIndex,
    fresh: false,
    deckSize: CAMPAIGN_ECONOMY.startingDeckSize,
    maxDeckSize: CAMPAIGN_ECONOMY.startingDeckSize,
    purchasedCards: [],
    lastCardPurchaseYear: 0,
    movedThisTurn: false,
    movementPointsLeft: CAMPAIGN_MOVEMENT_POINTS,
    moveStreak: 0,
  };
}

export function createCampaignState(
  seed: number,
  options: CreateCampaignOptions = {},
): CampaignState {
  assertSeed(seed);
  validateOptions(options);

  const playerFactionId = options.playerFactionId ?? 'poland';
  const difficulty = options.difficulty ?? 'normal';
  const startMode = options.startMode ?? 'historical';
  const startingSeason = options.startingSeason ?? 'spring';
  const playerLeaderIndex = options.leaderIndex ?? 0;
  const { ownership, rngState } = createOwnership(startMode, seed);
  const armies: Record<CampaignFactionId, CampaignArmy[]> = {
    poland: [],
    france: [],
    spain: [],
    ottoman: [],
    barbarian: [],
  };

  for (const factionId of playableFactionIds) {
    const province = CAMPAIGN_PROVINCES.find(
      (candidate) => ownership[candidate.id] === factionId,
    );
    if (!province) throw new RangeError(`No starting province for ${factionId}`);
    const leaderIndex =
      factionId === playerFactionId ? playerLeaderIndex : 0;
    armies[factionId].push(createArmy(factionId, province.id, leaderIndex, 0));
  }

  const barbarianProvinces = [
    ...barbarianArmyStarts.filter(
      (provinceId) => ownership[provinceId] === 'barbarian',
    ),
    ...CAMPAIGN_PROVINCES.filter(
      (province) =>
        ownership[province.id] === 'barbarian' &&
        !barbarianArmyStarts.includes(province.id),
    ).map(({ id }) => id),
  ].slice(0, 3);
  barbarianProvinces.forEach((provinceId, index) => {
    armies.barbarian.push(
      createArmy('barbarian', provinceId, index % 5, index),
    );
  });

  return {
    seed,
    rngState,
    playerFactionId,
    difficulty,
    startMode,
    startingSeason,
    season: startingSeason,
    year: 1650,
    turn: 1,
    ownership,
    conquests: {},
    armies,
    sieges: [],
    garrisonDeck: {},
    historicalUnlocks: createStarterHistoricalUnlocks(playerFactionId),
    historicalSwaps: { faction: [], neutral: [] },
    pendingReward: null,
    lastBattleReport: null,
    selectedArmyId: null,
    capitals: { ...CAMPAIGN_CAPITALS },
    ownershipSince: Object.fromEntries(
      CAMPAIGN_PROVINCES.map((province) => [province.id, 1650]),
    ),
    regionalEffects: [],
    eventLog: [
      {
        year: 1650,
        text: 'Kampania rozpoczęta. Europa czeka na nowego władcę.',
      },
    ],
    truces: {},
    victoryPoints: {
      poland:
        CAMPAIGN_ECONOMY.startingPoints + CAMPAIGN_ECONOMY.startingBonus.poland,
      france:
        CAMPAIGN_ECONOMY.startingPoints + CAMPAIGN_ECONOMY.startingBonus.france,
      spain:
        CAMPAIGN_ECONOMY.startingPoints + CAMPAIGN_ECONOMY.startingBonus.spain,
      ottoman:
        CAMPAIGN_ECONOMY.startingPoints +
        CAMPAIGN_ECONOMY.startingBonus.ottoman,
    },
    gameLengthYears: options.gameLengthYears ?? 20,
    campaignWinner: null,
    isOver: false,
  };
}

export interface CampaignLogEntry {
  year: number;
  text: string;
}

/** Dopisuje wpis do dziennika wydarzeń (najwyżej 80 ostatnich). */
export function addCampaignLog(
  state: CampaignState,
  text: string,
): CampaignState {
  return {
    ...state,
    eventLog: [...state.eventLog, { year: state.year, text }].slice(-80),
  };
}

function factionDisplayName(factionId: CampaignFactionId): string {
  return (
    FACTION_DEFINITIONS.find((faction) => faction.id === factionId)?.name ??
    factionId
  );
}

function provinceDisplayName(provinceId: string): string {
  return (
    CAMPAIGN_PROVINCES.find((province) => province.id === provinceId)
      ?.name ?? provinceId
  );
}

export function campaignProvince(state: CampaignState, provinceId: string) {
  return findProvince(CAMPAIGN_PROVINCES, provinceId);
}

export function selectCampaignArmy(
  state: CampaignState,
  armyId: string,
): CampaignState {
  assertNoPendingReward(state);
  if (state.isOver) throw new RangeError('Campaign is already over');
  if (!state.armies[state.playerFactionId].some((army) => army.id === armyId)) {
    throw new RangeError(`Unknown player campaign army: ${armyId}`);
  }
  return { ...state, selectedArmyId: armyId };
}

export interface CampaignDiplomacyStatus {
  status: 'war' | 'truce';
  /** Lata pozostałe do końca rozejmu (0 przy wojnie). */
  yearsRemaining: number;
}

export const CAMPAIGN_TRUCE_YEARS = 3;

function ownedProvinceCount(
  state: CampaignState,
  factionId: CampaignFactionId,
): number {
  return CAMPAIGN_PROVINCES.filter(
    ({ id }) => state.ownership[id] === factionId,
  ).length;
}

/** Czy między graczem a frakcją obowiązuje rozejm. Barbarzyńcy nie negocjują. */
export function hasCampaignTruce(
  state: CampaignState,
  factionId: CampaignFactionId,
): boolean {
  if (factionId === 'barbarian' || factionId === state.playerFactionId) {
    return false;
  }
  return (state.truces[factionId] ?? 0) > 0;
}

export function getCampaignDiplomacy(
  state: CampaignState,
  factionId: CampaignFactionId,
): CampaignDiplomacyStatus {
  const yearsRemaining =
    factionId === 'barbarian' || factionId === state.playerFactionId
      ? 0
      : (state.truces[factionId] ?? 0);
  return yearsRemaining > 0
    ? { status: 'truce', yearsRemaining }
    : { status: 'war', yearsRemaining: 0 };
}

export type CampaignTruceProposalResult =
  | { accepted: true; state: CampaignState; years: number }
  | { accepted: false; state: CampaignState; reason: string };

/**
 * Propozycja rozejmu na CAMPAIGN_TRUCE_YEARS lat. Obowiązuje najwyżej jeden
 * rozejm naraz, a frakcja przyjmuje go, gdy gracz nie jest od niej wyraźnie
 * słabszy (różnica prowincji co najwyżej 2 na jej korzyść).
 */
export function proposeCampaignTruce(
  state: CampaignState,
  factionId: CampaignPlayableFactionId,
): CampaignTruceProposalResult {
  assertNoPendingReward(state);
  if (state.isOver) throw new RangeError('Campaign is already over');
  if (factionId === state.playerFactionId) {
    throw new RangeError('Cannot propose a truce to the player faction');
  }
  if (hasCampaignTruce(state, factionId)) {
    return {
      accepted: false,
      state,
      reason: 'Rozejm z tą frakcją już obowiązuje.',
    };
  }
  const activeTruce = Object.entries(state.truces).find(
    ([, years]) => (years ?? 0) > 0,
  );
  if (activeTruce) {
    return {
      accepted: false,
      state,
      reason: 'Obowiązuje już inny rozejm — naraz można utrzymać tylko jeden.',
    };
  }
  const playerProvinces = ownedProvinceCount(state, state.playerFactionId);
  const factionProvinces = ownedProvinceCount(state, factionId);
  if (factionProvinces === 0) {
    return { accepted: false, state, reason: 'Ta frakcja już nie istnieje.' };
  }
  if (playerProvinces + 2 < factionProvinces) {
    return {
      accepted: false,
      state,
      reason:
        'Frakcja odrzuca rozejm — uważa się za wyraźnie silniejszą. Zdobądź więcej prowincji i spróbuj ponownie.',
    };
  }
  return {
    accepted: true,
    years: CAMPAIGN_TRUCE_YEARS,
    state: addCampaignLog(
      {
        ...state,
        truces: { ...state.truces, [factionId]: CAMPAIGN_TRUCE_YEARS },
        // Oblężenia między stronami rozejmu wygasają.
        sieges: state.sieges.filter(
          (siege) =>
            !(
              (siege.attackerFactionId === state.playerFactionId &&
                state.ownership[siege.targetProvinceId] === factionId) ||
              (siege.attackerFactionId === factionId &&
                state.ownership[siege.targetProvinceId] ===
                  state.playerFactionId)
            ),
        ),
      },
      `🕊️ Rozejm z frakcją ${factionDisplayName(factionId)} na ${CAMPAIGN_TRUCE_YEARS} lata.`,
    ),
  };
}

/** Punkty ruchu armii na rok. Wejście do prowincji kosztuje zależnie od terenu. */
export const CAMPAIGN_MOVEMENT_POINTS = 3;

export const CAMPAIGN_RELIEF_COST: Record<CampaignRelief, number> = {
  plain: 1,
  hills: 2,
  forest: 2,
  mountains: 3,
};

export const CAMPAIGN_RELIEF_LABEL: Record<CampaignRelief, string> = {
  plain: 'Nizina',
  hills: 'Wzgórza',
  forest: 'Las',
  mountains: 'Góry',
};

/** Koszt wejścia armii do prowincji w punktach ruchu (czas przejścia). */
export function campaignMoveCost(targetProvinceId: string): number {
  const province = CAMPAIGN_PROVINCES.find(
    (candidate) => candidate.id === targetProvinceId,
  );
  if (!province) {
    throw new RangeError(`Unknown campaign province: ${targetProvinceId}`);
  }
  return CAMPAIGN_RELIEF_COST[province.relief];
}

export interface CampaignRoute {
  targetProvinceId: string;
  /** Prowincje trasy bez startu, z celem na końcu. */
  path: string[];
  /** Łączny koszt wejść w punktach ruchu. */
  totalCost: number;
  /** Ile lat zajmie marsz przy pełnych punktach ruchu co rok. */
  years: number;
  /** Czy cel jest osiągalny jeszcze w tym roku. */
  reachableThisYear: boolean;
  /** Czy trasa kończy się bitwą (cel wrogi). */
  endsInBattle: boolean;
}

/**
 * Najtańsze trasy wybranej armii do każdej prowincji (Dijkstra po kosztach
 * terenu). Lata liczone przy CAMPAIGN_MOVEMENT_POINTS punktach na rok,
 * z uwzględnieniem punktów pozostałych w bieżącym roku.
 */
export function campaignRoutes(
  state: CampaignState,
  armyId: string,
): CampaignRoute[] {
  const factionId = state.playerFactionId;
  const army = state.armies[factionId].find(
    (candidate) => candidate.id === armyId,
  );
  if (!army) return [];
  const dist = new Map<string, number>([[army.provinceId, 0]]);
  const prev = new Map<string, string>();
  const visited = new Set<string>();
  while (visited.size < CAMPAIGN_PROVINCES.length) {
    let current: string | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const [id, cost] of dist) {
      if (!visited.has(id) && cost < best) {
        best = cost;
        current = id;
      }
    }
    if (current === null) break;
    visited.add(current);
    for (const neighborId of adjacency.get(current) ?? []) {
      const next = best + campaignMoveCost(neighborId);
      if (next < (dist.get(neighborId) ?? Number.POSITIVE_INFINITY)) {
        dist.set(neighborId, next);
        prev.set(neighborId, current);
      }
    }
  }
  const routes: CampaignRoute[] = [];
  for (const province of CAMPAIGN_PROVINCES) {
    if (province.id === army.provinceId) continue;
    const totalCost = dist.get(province.id);
    if (totalCost === undefined) continue;
    const path: string[] = [];
    let cursor: string | undefined = province.id;
    while (cursor && cursor !== army.provinceId) {
      path.unshift(cursor);
      cursor = prev.get(cursor);
    }
    const remainingThisYear = army.movementPointsLeft;
    const years =
      totalCost <= remainingThisYear
        ? 1
        : 1 +
          Math.ceil(
            (totalCost - remainingThisYear) / CAMPAIGN_MOVEMENT_POINTS,
          );
    routes.push({
      targetProvinceId: province.id,
      path,
      totalCost,
      years,
      reachableThisYear: totalCost <= remainingThisYear,
      endsInBattle: state.ownership[province.id] !== factionId,
    });
  }
  return routes.sort(
    (a, b) => a.totalCost - b.totalCost || a.years - b.years,
  );
}

export function getAvailableCampaignMoves(
  state: CampaignState,
): string[] {
  if (state.pendingReward) return [];
  if (!state.selectedArmyId) return [];
  const army = state.armies[state.playerFactionId].find(
    (candidate) => candidate.id === state.selectedArmyId,
  );
  if (!army || army.movementPointsLeft <= 0 || state.isOver) return [];
  const neighbors = adjacency.get(army.provinceId);
  if (!neighbors) return [];
  return CAMPAIGN_PROVINCES.filter(
    (province) =>
      neighbors.has(province.id) &&
      CAMPAIGN_RELIEF_COST[province.relief] <= army.movementPointsLeft &&
      !hasCampaignTruce(state, state.ownership[province.id] ?? 'barbarian'),
  ).map(({ id }) => id);
}

function moveArmy(army: CampaignArmy, cost: number): CampaignArmy {
  const moveStreak = army.moveStreak + 1;
  const movementPointsLeft = Math.max(0, army.movementPointsLeft - cost);
  return {
    ...army,
    movementPointsLeft,
    movedThisTurn: movementPointsLeft <= 0,
    moveStreak,
    deckSize:
      moveStreak > 6 ? Math.max(12, army.deckSize - 1) : army.deckSize,
  };
}

function exhaustArmy(army: CampaignArmy): CampaignArmy {
  return { ...army, movementPointsLeft: 0, movedThisTurn: true };
}

function updateArmy(
  state: CampaignState,
  factionId: CampaignFactionId,
  army: CampaignArmy,
): CampaignState {
  return {
    ...state,
    armies: {
      ...state.armies,
      [factionId]: state.armies[factionId].map((candidate) =>
        candidate.id === army.id ? army : candidate,
      ),
    },
  };
}

export function moveCampaignArmyForFaction(
  state: CampaignState,
  factionId: CampaignFactionId,
  armyId: string,
  targetProvinceId: string,
): CampaignMoveResult {
  assertNoPendingReward(state);
  if (state.isOver) throw new RangeError('Campaign is already over');
  const army = state.armies[factionId].find(
    (candidate) => candidate.id === armyId,
  );
  if (!army) {
    throw new RangeError(`Unknown ${factionId} campaign army: ${armyId}`);
  }
  if (army.movementPointsLeft <= 0) {
    throw new RangeError(`Campaign army has already moved this year: ${armyId}`);
  }
  const targetProvince = findProvince(CAMPAIGN_PROVINCES, targetProvinceId);
  const moveCost = CAMPAIGN_RELIEF_COST[targetProvince.relief];
  if (moveCost > army.movementPointsLeft) {
    throw new RangeError(
      `Campaign terrain too difficult this year: ${targetProvinceId} costs ${moveCost}, army has ${army.movementPointsLeft}`,
    );
  }
  if (!adjacency.get(army.provinceId)?.has(targetProvinceId)) {
    throw new RangeError(
      `Campaign provinces are not connected: ${army.provinceId}/${targetProvinceId}`,
    );
  }
  const targetOwner = state.ownership[targetProvinceId];
  if (
    targetOwner &&
    targetOwner !== factionId &&
    ((factionId === state.playerFactionId &&
      hasCampaignTruce(state, targetOwner)) ||
      (targetOwner === state.playerFactionId &&
        hasCampaignTruce(state, factionId)))
  ) {
    throw new RangeError(
      `Campaign truce blocks this attack: ${factionId}/${targetOwner}`,
    );
  }

  const isBattle = state.ownership[targetProvinceId] !== factionId;
  const movedArmy = isBattle
    ? exhaustArmy(moveArmy(army, moveCost))
    : moveArmy(army, moveCost);
  const updatedState = updateArmy(
    state,
    factionId,
    state.ownership[targetProvinceId] === factionId
      ? { ...movedArmy, provinceId: targetProvinceId }
      : movedArmy,
  );
  const nextState = {
    ...updatedState,
    sieges: state.sieges.filter((siege) => siege.armyId !== army.id),
  };

  if (state.ownership[targetProvinceId] === factionId) {
    return { type: 'moved', state: nextState };
  }

  const defenderFactionId = state.ownership[targetProvinceId];
  if (!defenderFactionId) {
    throw new RangeError(`Province has no campaign owner: ${targetProvinceId}`);
  }
  const attacker = FACTION_DEFINITIONS.find(
    (candidate) => candidate.id === factionId,
  );
  const defender = FACTION_DEFINITIONS.find(
    (candidate) => candidate.id === defenderFactionId,
  );
  const defenderArmy = state.armies[defenderFactionId].find(
    (candidate) => candidate.provinceId === targetProvinceId,
  );
  const attackerLeaderId = attacker?.leaders[army.leaderIndex]?.id;
  const defenderLeaderId =
    defender?.leaders[defenderArmy?.leaderIndex ?? 0]?.id;
  if (!attackerLeaderId || !defenderLeaderId) {
    throw new RangeError('Could not resolve campaign battle commanders');
  }

  return {
    type: 'battle',
    state: nextState,
    battle: {
      attackerFactionId: factionId,
      defenderFactionId,
      attackerArmyId: army.id,
      fromProvinceId: army.provinceId,
      targetProvinceId,
      terrainId: targetProvince.terrain,
      attackerLeaderId,
      defenderLeaderId,
      attackerDeckSize: army.deckSize,
      defenderDeckSize:
        defenderArmy?.deckSize ?? state.garrisonDeck[targetProvinceId] ?? CAMPAIGN_ECONOMY.garrisonDeckSize,
      defenderHasArmy: defenderArmy !== undefined,
      attackerExtraCards: [...army.purchasedCards],
      defenderExtraCards: defenderArmy
        ? [...defenderArmy.purchasedCards]
        : [],
      attackerPowerDelta: regionalPowerDelta(state, army.provinceId),
      defenderPowerDelta: regionalPowerDelta(state, targetProvinceId),
    },
  };
}

export function repositionCampaignArmyForFaction(
  state: CampaignState,
  factionId: CampaignFactionId,
  armyId: string,
  targetProvinceId: string,
): CampaignState {
  assertNoPendingReward(state);
  if (state.isOver) throw new RangeError('Campaign is already over');
  const army = state.armies[factionId].find(
    (candidate) => candidate.id === armyId,
  );
  if (!army) {
    throw new RangeError(`Unknown ${factionId} campaign army: ${armyId}`);
  }
  if (army.movedThisTurn) {
    throw new RangeError(`Campaign army has already moved this year: ${armyId}`);
  }
  if (state.ownership[targetProvinceId] !== factionId) {
    throw new RangeError('Campaign regroup target must be friendly territory');
  }
  if (
    !Array.from(adjacency.get(targetProvinceId) ?? []).some(
      (neighborId) => state.ownership[neighborId] !== factionId,
    )
  ) {
    throw new RangeError('Campaign regroup target must be on the front line');
  }
  return {
    ...updateArmy(state, factionId, {
      ...exhaustArmy(moveArmy(army, CAMPAIGN_MOVEMENT_POINTS)),
      provinceId: targetProvinceId,
    }),
    sieges: state.sieges.filter((siege) => siege.armyId !== army.id),
  };
}

export function getCampaignSiege(
  state: CampaignState,
  targetProvinceId: string,
): CampaignSiege | null {
  return (
    state.sieges.find(
      (siege) => siege.targetProvinceId === targetProvinceId,
    ) ?? null
  );
}

export function beginCampaignSiege(
  state: CampaignState,
  armyId: string,
  targetProvinceId: string,
): CampaignState {
  assertNoPendingReward(state);
  if (state.isOver) throw new RangeError('Campaign is already over');
  const factionId = state.playerFactionId;
  const army = state.armies[factionId].find(
    (candidate) => candidate.id === armyId,
  );
  if (!army) throw new RangeError(`Unknown player campaign army: ${armyId}`);
  if (army.movedThisTurn) {
    throw new RangeError(`Campaign army has already moved this year: ${armyId}`);
  }
  const province = findProvince(CAMPAIGN_PROVINCES, targetProvinceId);
  if (!adjacency.get(army.provinceId)?.has(targetProvinceId)) {
    throw new RangeError(
      `Campaign provinces are not connected: ${army.provinceId}/${targetProvinceId}`,
    );
  }
  const defenderFactionId = state.ownership[targetProvinceId];
  if (!defenderFactionId || defenderFactionId === factionId) {
    throw new RangeError('Campaign sieges require a hostile province');
  }
  if (hasCampaignTruce(state, defenderFactionId)) {
    throw new RangeError('Campaign truce blocks this siege');
  }

  const existingSiege = state.sieges.find(
    (siege) => siege.armyId === armyId,
  );
  const sieges = state.sieges.filter((siege) => siege.armyId !== armyId);
  if (
    !existingSiege ||
    existingSiege.targetProvinceId !== targetProvinceId
  ) {
    sieges.push({
      attackerFactionId: factionId,
      armyId,
      targetProvinceId: province.id,
      turns: 1,
    });
  } else {
    sieges.push(existingSiege);
  }
  return addCampaignLog(
    {
      ...updateArmy(state, factionId, exhaustArmy(army)),
      selectedArmyId: null,
      sieges,
    },
    `🏰 Rozpoczęto oblężenie prowincji ${province.name}.`,
  );
}

export function moveCampaignArmy(
  state: CampaignState,
  armyId: string,
  targetProvinceId: string,
): CampaignMoveResult {
  return moveCampaignArmyForFaction(
    state,
    state.playerFactionId,
    armyId,
    targetProvinceId,
  );
}

function drawCampaignReward(
  state: CampaignState,
  provinceId: string,
): { pendingReward: CampaignState['pendingReward']; rngState: number } {
  const owned = new Set([
    ...state.historicalUnlocks.faction,
    ...state.historicalUnlocks.neutral,
  ]);
  const factionCards = historicalCards.filter(
    (card) =>
      card.poolGroup === state.playerFactionId && !owned.has(card.id),
  );
  const neutralCards = historicalCards.filter(
    (card) => card.poolGroup === 'neutral' && !owned.has(card.id),
  );
  if (factionCards.length + neutralCards.length === 0) {
    return { pendingReward: null, rngState: state.rngState };
  }

  let rngState = state.rngState;
  const factionShuffle = shuffleWithSeed(factionCards, rngState);
  rngState = factionShuffle.nextState;
  const neutralShuffle = shuffleWithSeed(neutralCards, rngState);
  rngState = neutralShuffle.nextState;
  const cardIds: string[] = [];
  if (factionShuffle.items[0]) cardIds.push(factionShuffle.items[0].id);
  if (neutralShuffle.items[0]) cardIds.push(neutralShuffle.items[0].id);
  const remaining = shuffleWithSeed(
    [
      ...factionShuffle.items.slice(1),
      ...neutralShuffle.items.slice(1),
    ],
    rngState,
  );
  rngState = remaining.nextState;
  while (cardIds.length < 3 && remaining.items.length > 0) {
    const card = remaining.items.shift();
    if (card) cardIds.push(card.id);
  }
  return {
    pendingReward: { provinceId, cardIds },
    rngState,
  };
}

function nearestOwnedProvinces(
  startProvinceId: string,
  factionId: CampaignFactionId,
  ownership: CampaignState['ownership'],
): string[] {
  let frontier = [startProvinceId];
  const visited = new Set(frontier);
  while (frontier.length > 0) {
    const candidates: string[] = [];
    const next: string[] = [];
    for (const provinceId of frontier) {
      for (const neighborId of adjacency.get(provinceId) ?? []) {
        if (visited.has(neighborId)) continue;
        visited.add(neighborId);
        if (ownership[neighborId] === factionId) candidates.push(neighborId);
        next.push(neighborId);
      }
    }
    if (candidates.length > 0) return candidates.sort();
    frontier = next;
  }
  return [];
}

export function resolveCampaignBattle(
  state: CampaignState,
  battle: CampaignBattle,
  winner: 'attacker' | 'defender' | 'draw',
): CampaignState {
  assertNoPendingReward(state);
  if (winner === 'draw') {
    return addCampaignLog(
      { ...state, lastBattleReport: { winner: 'draw', losses: [] } },
      `🤝 Remis pod ${provinceDisplayName(battle.targetProvinceId)} — ${factionDisplayName(battle.attackerFactionId)} nie zdobywa prowincji.`,
    );
  }
  let rngState = state.rngState;
  if (winner === 'defender') {
    const attackerArmy = state.armies[battle.attackerFactionId].find(
      (army) => army.id === battle.attackerArmyId,
    );
    if (!attackerArmy) {
      throw new RangeError('Campaign battle attacker no longer exists');
    }
    const defenderArmy = state.armies[battle.defenderFactionId].find(
      (army) => army.provinceId === battle.targetProvinceId,
    );
    const attackerDeckSize = Math.max(10, attackerArmy.deckSize - 2);
    const armies = {
      ...state.armies,
      [battle.attackerFactionId]: state.armies[battle.attackerFactionId].map(
        (army) => army.id === attackerArmy.id
          ? { ...army, deckSize: attackerDeckSize }
          : army,
      ),
      [battle.defenderFactionId]: defenderArmy
        ? state.armies[battle.defenderFactionId].map((army) =>
            army.id === defenderArmy.id
              ? { ...army, deckSize: Math.max(10, army.deckSize - 1) }
              : army,
          )
        : state.armies[battle.defenderFactionId],
    };
    const losses: CampaignBattleArmyLoss[] = [
      {
        factionId: battle.attackerFactionId,
        armyId: attackerArmy.id,
        cardsLost: 2,
        deckSize: attackerDeckSize,
        retreatProvinceId: attackerArmy.provinceId,
      },
    ];
    if (defenderArmy) {
      losses.push({
        factionId: battle.defenderFactionId,
        armyId: defenderArmy.id,
        cardsLost: 1,
        deckSize: Math.max(10, defenderArmy.deckSize - 1),
        retreatProvinceId: defenderArmy.provinceId,
      });
    }
    const scored = addVictoryPoints(
      addVictoryPoints(state, battle.defenderFactionId, CAMPAIGN_ECONOMY.defensePoints),
      battle.attackerFactionId,
      CAMPAIGN_ECONOMY.defeatPoints,
    );
    return addCampaignLog(
      {
        ...scored,
        rngState,
        armies,
        lastBattleReport: { winner: battle.defenderFactionId, losses },
      },
      `🛡️ ${factionDisplayName(battle.defenderFactionId)} broni ${provinceDisplayName(battle.targetProvinceId)} przed frakcją ${factionDisplayName(battle.attackerFactionId)}.`,
    );
  }

  const attackerArmy = state.armies[battle.attackerFactionId].find(
    (army) => army.id === battle.attackerArmyId,
  );
  if (!attackerArmy || attackerArmy.provinceId !== battle.fromProvinceId) {
    throw new RangeError('Campaign battle attacker no longer exists at origin');
  }
  if (state.ownership[battle.targetProvinceId] !== battle.defenderFactionId) {
    throw new RangeError('Campaign battle target ownership has changed');
  }

  const ownership = {
    ...state.ownership,
    [battle.targetProvinceId]: battle.attackerFactionId,
  };
  const conquests = {
    ...state.conquests,
    [battle.attackerFactionId]:
      (state.conquests[battle.attackerFactionId] ?? 0) + 1,
  };
  const armies = {
    ...state.armies,
    [battle.attackerFactionId]: state.armies[battle.attackerFactionId].map(
      (army) =>
        army.id === battle.attackerArmyId
          ? {
              ...army,
              provinceId: battle.targetProvinceId,
              deckSize: Math.max(10, army.deckSize - 1),
            }
          : army,
    ),
    [battle.defenderFactionId]: [...state.armies[battle.defenderFactionId]],
  };
  const defenderArmy = state.armies[battle.defenderFactionId].find(
    (army) => army.provinceId === battle.targetProvinceId,
  );
  const adjacentRetreats = Array.from(adjacency.get(battle.targetProvinceId) ?? [])
    .filter((provinceId) => state.ownership[provinceId] === battle.defenderFactionId)
    .sort();
  const retreatCandidates = adjacentRetreats.length > 0
    ? adjacentRetreats
    : nearestOwnedProvinces(battle.targetProvinceId, battle.defenderFactionId, state.ownership);
  let retreatProvinceId: string | undefined;
  if (retreatCandidates.length === 1) {
    retreatProvinceId = retreatCandidates[0];
  } else if (retreatCandidates.length > 1) {
    const random = nextRandom(rngState);
    rngState = random.nextState;
    retreatProvinceId = retreatCandidates[Math.floor(random.value * retreatCandidates.length)];
  }
  armies[battle.defenderFactionId] = armies[battle.defenderFactionId].flatMap(
    (army) => {
      if (army.provinceId !== battle.targetProvinceId) return [army];
      const noAdjacentRetreat = adjacentRetreats.length === 0;
      const baseDeckSize = Math.max(10, army.deckSize - 2);
      const deckSize = noAdjacentRetreat
        ? Math.max(12, baseDeckSize - 2)
        : baseDeckSize;
      return [
        {
          ...army,
          provinceId: retreatProvinceId ?? battle.targetProvinceId,
          deckSize,
        },
      ];
    },
  );
  const attacker = armies[battle.attackerFactionId].find(
    (army) => army.id === battle.attackerArmyId,
  );
  const defender = defenderArmy
    ? armies[battle.defenderFactionId].find((army) => army.id === defenderArmy.id)
    : undefined;
  const losses: CampaignBattleArmyLoss[] = [];
  if (attacker) {
    losses.push({
      factionId: battle.attackerFactionId,
      armyId: attacker.id,
      cardsLost: 1,
      deckSize: attacker.deckSize,
      retreatProvinceId: attacker.provinceId,
    });
  }
  if (defender) {
    const noAdjacentRetreat = adjacentRetreats.length === 0;
    losses.push({
      factionId: battle.defenderFactionId,
      armyId: defender.id,
      cardsLost: noAdjacentRetreat ? 4 : 2,
      deckSize: defender.deckSize,
      retreatProvinceId: defender.provinceId,
    });
  }

  const attackerFaction = FACTION_DEFINITIONS.find(
    (faction) => faction.id === battle.attackerFactionId,
  );
  // Nacje grywalne kupują armie za punkty zwycięstwa; zbójcy nadal
  // rosną w siłę wraz z podbojami, by naciskać na graczy.
  const conquestCount = conquests[battle.attackerFactionId] ?? 0;
  const requiresNewArmy =
    battle.attackerFactionId === 'barbarian' &&
    conquestCount >= 3 &&
    conquestCount % 3 === 0 &&
    armies.barbarian.length < 4;
  if (requiresNewArmy && attackerFaction) {
    const usedLeaderIndices = armies[battle.attackerFactionId].map(
      (army) => army.leaderIndex,
    );
    const leaderIndex = attackerFaction.leaders.findIndex(
      (_, index) => !usedLeaderIndices.includes(index),
    );
    if (leaderIndex >= 0) {
      const usedArmyIds = new Set(
        armies[battle.attackerFactionId].map((army) => army.id),
      );
      let armyIndex = armies[battle.attackerFactionId].length;
      while (
        usedArmyIds.has(`${battle.attackerFactionId}-${armyIndex + 1}`)
      ) {
        armyIndex++;
      }
      armies[battle.attackerFactionId] = [
        ...armies[battle.attackerFactionId],
        {
          ...createArmy(
            battle.attackerFactionId,
            battle.targetProvinceId,
            leaderIndex,
            armyIndex,
          ),
          fresh: true,
          movedThisTurn: true,
          movementPointsLeft: 0,
        },
      ];
    }
  }

  const ownsAllProvinces = CAMPAIGN_PROVINCES.every(
    (province) => ownership[province.id] === battle.attackerFactionId,
  );
  const playerHasProvinces = CAMPAIGN_PROVINCES.some(
    (province) => ownership[province.id] === state.playerFactionId,
  );
  const isOver =
    state.isOver ||
    ownsAllProvinces ||
    (!playerHasProvinces && state.playerFactionId !== battle.attackerFactionId);
  const reward =
    battle.attackerFactionId === state.playerFactionId && !isOver
      ? drawCampaignReward(state, battle.targetProvinceId)
      : { pendingReward: null, rngState };
  const capturedCapital =
    battle.defenderFactionId !== 'barbarian' &&
    (state.capitals[battle.defenderFactionId] ??
      CAMPAIGN_CAPITALS[battle.defenderFactionId]) ===
      battle.targetProvinceId;
  const scoredState = addVictoryPoints(
    addVictoryPoints(
      state,
      battle.attackerFactionId,
      (battle.defenderFactionId === 'barbarian'
        ? CAMPAIGN_ECONOMY.conquestPoints - 1
        : CAMPAIGN_ECONOMY.conquestPoints) +
        (capturedCapital ? CAMPAIGN_ECONOMY.capitalCapturePoints : 0),
    ),
    battle.defenderFactionId,
    CAMPAIGN_ECONOMY.defeatPoints,
  );
  // Nowa stolica po utracie: prowincja najdłużej w granicach nacji.
  const capitals = { ...state.capitals };
  let capitalLog = '';
  if (capturedCapital && battle.defenderFactionId !== 'barbarian') {
    const defenderId = battle.defenderFactionId;
    const candidates = CAMPAIGN_PROVINCES.filter(
      (province) => ownership[province.id] === defenderId,
    ).sort(
      (a, b) =>
        (state.ownershipSince[a.id] ?? 1650) -
          (state.ownershipSince[b.id] ?? 1650) || a.id.localeCompare(b.id),
    );
    const newCapital = candidates[0];
    if (newCapital) {
      capitals[defenderId] = newCapital.id;
      capitalLog = ` 👑 Nową stolicą frakcji ${factionDisplayName(defenderId)} zostaje ${newCapital.name} (najdłużej w jej granicach).`;
    }
  }
  // Karta kampanijna za podbój stolicy (raz na nację).
  let specialCardLog = '';
  if (capturedCapital && battle.attackerFactionId !== 'barbarian') {
    const specialCardId =
      CAMPAIGN_SPECIAL_CARDS[battle.attackerFactionId];
    const alreadyHas = armies[battle.attackerFactionId].some((army) =>
      army.purchasedCards.includes(specialCardId),
    );
    if (!alreadyHas) {
      armies[battle.attackerFactionId] = armies[
        battle.attackerFactionId
      ].map((army) =>
        army.id === battle.attackerArmyId
          ? {
              ...army,
              deckSize: Math.min(26, army.deckSize + 1),
              maxDeckSize: Math.min(26, army.maxDeckSize + 1),
              purchasedCards: [...army.purchasedCards, specialCardId],
            }
          : army,
      );
      const specialCard = CARD_DEFINITIONS.find(
        (card) => card.id === specialCardId,
      );
      specialCardLog = ` 🃏 ${factionDisplayName(battle.attackerFactionId)} zdobywają kartę kampanijną: ${specialCard?.name ?? specialCardId}!`;
    }
  }
  const conquered = addCampaignLog(
    {
      ...scoredState,
      rngState: reward.rngState,
      ownership,
      capitals,
      ownershipSince: {
        ...state.ownershipSince,
        [battle.targetProvinceId]: state.year,
      },
      conquests,
      armies,
      sieges: state.sieges.filter(
        (siege) =>
          siege.targetProvinceId !== battle.targetProvinceId &&
          siege.armyId !== battle.attackerArmyId,
      ),
      pendingReward: reward.pendingReward,
      campaignWinner:
        ownsAllProvinces && battle.attackerFactionId !== 'barbarian'
          ? battle.attackerFactionId
          : state.campaignWinner,
      isOver,
      lastBattleReport: { winner: battle.attackerFactionId, losses },
    },
    `⚔️ ${factionDisplayName(battle.attackerFactionId)} zdobywa ${provinceDisplayName(battle.targetProvinceId)} (dotąd: ${factionDisplayName(battle.defenderFactionId)})${capturedCapital ? ' — stolica zdobyta! 👑' : ''}.${capitalLog}${specialCardLog}`,
  );
  return isOver
    ? addCampaignLog(
        conquered,
        ownsAllProvinces
          ? `👑 ${factionDisplayName(battle.attackerFactionId)} władają całą Europą. Kampania zakończona.`
          : '💀 Twoja nacja straciła ostatnią prowincję. Kampania zakończona.',
      )
    : conquered;
}

export function chooseCampaignReward(
  state: CampaignState,
  cardId: string,
): CampaignState {
  const pendingReward = state.pendingReward;
  if (!pendingReward || !pendingReward.cardIds.includes(cardId)) {
    throw new RangeError(`Card is not an available campaign reward: ${cardId}`);
  }
  const card = historicalCardById.get(cardId);
  if (!card) throw new RangeError(`Unknown historical card: ${cardId}`);

  const historicalUnlocks =
    card.poolGroup === 'neutral'
      ? {
          ...state.historicalUnlocks,
          neutral: [...state.historicalUnlocks.neutral, cardId],
        }
      : card.poolGroup === state.playerFactionId
        ? {
            ...state.historicalUnlocks,
            faction: [...state.historicalUnlocks.faction, cardId],
          }
        : null;
  if (!historicalUnlocks) {
    throw new RangeError(`Historical reward belongs to another faction: ${cardId}`);
  }
  return { ...state, historicalUnlocks, pendingReward: null };
}

export function setCampaignHistoricalSwaps(
  state: CampaignState,
  swaps: CampaignHistoricalSwaps,
): CampaignState {
  assertNoPendingReward(state);
  if (state.isOver) throw new RangeError('Campaign is already over');
  const unlocked = new Set([
    ...state.historicalUnlocks.faction,
    ...state.historicalUnlocks.neutral,
  ]);
  for (const [poolGroup, cardIds, limit] of [
    [state.playerFactionId, swaps.faction, 3],
    ['neutral', swaps.neutral, 2],
  ] as const) {
    if (cardIds.length > limit || new Set(cardIds).size !== cardIds.length) {
      throw new RangeError(`Invalid historical swaps for pool ${poolGroup}`);
    }
    if (
      cardIds.some(
        (cardId) =>
          !unlocked.has(cardId) ||
          historicalCardById.get(cardId)?.poolGroup !== poolGroup,
      )
    ) {
      throw new RangeError(`Historical swap is not unlocked for pool ${poolGroup}`);
    }
  }
  const swapLimits = validateHistoricalSwapLimits(
    state.playerFactionId,
    swaps,
  );
  if (!swapLimits.valid) {
    throw new RangeError(swapLimits.message ?? HISTORICAL_SWAP_LIMIT_MESSAGE);
  }
  return {
    ...state,
    historicalSwaps: {
      faction: [...swaps.faction],
      neutral: [...swaps.neutral],
    },
  };
}

export function campaignProvinceCount(
  state: CampaignState,
  factionId: CampaignFactionId,
): number {
  return CAMPAIGN_PROVINCES.filter(
    (province) => state.ownership[province.id] === factionId,
  ).length;
}

/** Roczny dochód PW: stolica + prowincje + premia imperium. */
export function campaignIncome(
  state: CampaignState,
  factionId: CampaignPlayableFactionId,
): number {
  const provinces = campaignProvinceCount(state, factionId);
  if (provinces === 0) return 0;
  const capitalId = state.capitals[factionId] ?? CAMPAIGN_CAPITALS[factionId];
  const capitalHeld = state.ownership[capitalId] === factionId;
  return (
    (capitalHeld ? CAMPAIGN_ECONOMY.capitalIncomeByFaction[factionId] : 0) +
    Math.max(0, provinces - (capitalHeld ? 1 : 0)) *
      CAMPAIGN_ECONOMY.provinceIncome +
    Math.floor(provinces / CAMPAIGN_ECONOMY.empireBonusPer)
  );
}

export function campaignPoints(
  state: CampaignState,
  factionId: CampaignFactionId,
): number {
  if (factionId === 'barbarian') return 0;
  return state.victoryPoints[factionId] ?? 0;
}

function addVictoryPoints(
  state: CampaignState,
  factionId: CampaignFactionId,
  delta: number,
): CampaignState {
  if (factionId === 'barbarian' || delta === 0) return state;
  return {
    ...state,
    victoryPoints: {
      ...state.victoryPoints,
      [factionId]: campaignPoints(state, factionId) + delta,
    },
  };
}

/** Ranking nacji: PW, przy remisie liczba prowincji. */
export function campaignStandings(
  state: CampaignState,
): Array<{
  factionId: CampaignPlayableFactionId;
  points: number;
  provinces: number;
  income: number;
}> {
  return playableFactionIds
    .map((factionId) => ({
      factionId,
      points: campaignPoints(state, factionId),
      provinces: campaignProvinceCount(state, factionId),
      income: campaignIncome(state, factionId),
    }))
    .sort((a, b) => b.points - a.points || b.provinces - a.provinces);
}

export interface CampaignCardOffer {
  cardId: string;
  name: string;
  str: number;
  ability: string;
  armTag?: string;
  /** Koszt w PW. */
  cost: number;
  /** Ile sztuk można dokupić do jednej armii. */
  stock: number;
  /** Ile sztuk armia już ma dokupionych. */
  owned: number;
}

/**
 * Cennik kart za PW — jedna formuła dla wszystkich nacji:
 * koszt rośnie z siłą karty, zdolności wsparcia (medyk, szpieg) i więzi
 * (bond) mają dopłatę, bo ich wartość rośnie z rozmiarem talii.
 * Bohaterowie, zdrajcy i karty taktyczne nie są na sprzedaż.
 */
export function campaignCardCost(card: {
  str: number;
  ability: string;
}): number {
  const base =
    card.str <= 3 ? 2 : card.str === 4 ? 3 : card.str === 5 ? 4 : card.str === 6 ? 5 : card.str === 7 ? 6 : 7;
  const premium =
    card.ability === 'medic' || card.ability === 'spy'
      ? 2
      : card.ability === 'bond'
        ? 1
        : 0;
  return base + premium;
}

/** Limit sztuk na armię: silne i wspierające karty są rzadsze. */
export function campaignCardStock(card: {
  str: number;
  ability: string;
}): number {
  if (card.ability === 'medic' || card.ability === 'spy') return 1;
  if (card.str >= 7) return 1;
  if (card.str === 6) return 2;
  return 3;
}

/** Oferta sklepu talii dla armii danej nacji. */
export function campaignCardShop(
  state: CampaignState,
  factionId: CampaignPlayableFactionId,
  armyId: string,
): CampaignCardOffer[] {
  const army = state.armies[factionId].find(
    (candidate) => candidate.id === armyId,
  );
  if (!army) return [];
  return CARD_DEFINITIONS.filter(
    (card) =>
      card.source === 'faction' &&
      card.faction === factionId &&
      !card.hero &&
      !card.traitor &&
      card.str > 0,
  )
    .map((card) => ({
      cardId: card.id,
      name: card.name,
      str: card.str,
      ability: card.ability,
      ...(card.armTag ? { armTag: card.armTag } : {}),
      cost: campaignCardCost(card),
      stock: campaignCardStock(card),
      owned: army.purchasedCards.filter((id) => id === card.id).length,
    }))
    .sort((a, b) => a.cost - b.cost || b.str - a.str);
}

/** Kupuje kartę do talii armii za PW (talia rośnie o 1, maks. 26). */
export function buyCampaignCard(
  state: CampaignState,
  factionId: CampaignPlayableFactionId,
  armyId: string,
  cardId: string,
): CampaignState {
  const army = state.armies[factionId].find(
    (candidate) => candidate.id === armyId,
  );
  if (!army) throw new RangeError('Campaign army does not exist');
  const offer = campaignCardShop(state, factionId, armyId).find(
    (candidate) => candidate.cardId === cardId,
  );
  if (!offer) throw new RangeError('Karta niedostępna dla tej nacji');
  if (army.lastCardPurchaseYear === state.year) {
    throw new RangeError('Armia kupiła już kartę w tym roku');
  }
  if (offer.owned >= offer.stock) {
    throw new RangeError('Wyczerpano limit tej karty dla armii');
  }
  if (army.maxDeckSize >= CAMPAIGN_ECONOMY.maxDeckSize) {
    throw new RangeError('Talia ma już maksymalny rozmiar');
  }
  if (campaignPoints(state, factionId) < offer.cost) {
    throw new RangeError('Za mało punktów zwycięstwa');
  }
  const next = addVictoryPoints(state, factionId, -offer.cost);
  return addCampaignLog(
    {
      ...next,
      armies: {
        ...next.armies,
        [factionId]: next.armies[factionId].map((candidate) =>
          candidate.id === armyId
            ? {
                ...candidate,
                maxDeckSize: candidate.maxDeckSize + 1,
                deckSize: candidate.deckSize + 1,
                purchasedCards: [...candidate.purchasedCards, cardId],
                lastCardPurchaseYear: state.year,
              }
            : candidate,
        ),
      },
    },
    `🃏 ${factionDisplayName(factionId)} dokupuje kartę ${offer.name} za ${offer.cost} PW.`,
  );
}

/** Tworzy nową armię za PW (w stolicy, talia 18, rusza od następnego roku). */
export function recruitCampaignArmy(
  state: CampaignState,
  factionId: CampaignPlayableFactionId,
): CampaignState {
  if (state.armies[factionId].length >= CAMPAIGN_ECONOMY.maxArmies) {
    throw new RangeError('Osiągnięto maksymalną liczbę armii');
  }
  if (campaignPoints(state, factionId) < CAMPAIGN_ECONOMY.newArmyCost) {
    throw new RangeError('Za mało punktów zwycięstwa');
  }
  const capitalId = state.capitals[factionId] ?? CAMPAIGN_CAPITALS[factionId];
  const spawnProvinceId =
    state.ownership[capitalId] === factionId
      ? capitalId
      : CAMPAIGN_PROVINCES.find(
          (province) => state.ownership[province.id] === factionId,
        )?.id;
  if (!spawnProvinceId) throw new RangeError('Brak prowincji do rekrutacji');
  const faction = FACTION_DEFINITIONS.find((f) => f.id === factionId);
  const usedLeaders = state.armies[factionId].map((a) => a.leaderIndex);
  const leaderIndex =
    faction?.leaders.findIndex((_, i) => !usedLeaders.includes(i)) ?? 0;
  const usedIds = new Set(state.armies[factionId].map((a) => a.id));
  let armyIndex = state.armies[factionId].length;
  while (usedIds.has(`${factionId}-${armyIndex + 1}`)) armyIndex++;
  const next = addVictoryPoints(state, factionId, -CAMPAIGN_ECONOMY.newArmyCost);
  return addCampaignLog(
    {
      ...next,
      armies: {
        ...next.armies,
        [factionId]: [
          ...next.armies[factionId],
          {
            ...createArmy(
              factionId,
              spawnProvinceId,
              Math.max(0, leaderIndex),
              armyIndex,
            ),
            fresh: true,
            deckSize: CAMPAIGN_ECONOMY.newArmyDeckSize,
            movedThisTurn: true,
            movementPointsLeft: 0,
          },
        ],
      },
    },
    `♟️ ${factionDisplayName(factionId)} wystawia nową armię w ${provinceDisplayName(spawnProvinceId)} za ${CAMPAIGN_ECONOMY.newArmyCost} PW.`,
  );
}

/** AI wydaje PW: najpierw druga armia, potem powiększanie talii. */
function aiSpendVictoryPoints(
  state: CampaignState,
  factionId: CampaignPlayableFactionId,
): CampaignState {
  let next = state;
  if (
    next.armies[factionId].length < CAMPAIGN_ECONOMY.maxArmies &&
    campaignPoints(next, factionId) >=
      CAMPAIGN_ECONOMY.newArmyCost + (next.armies[factionId].length < 2 ? 4 : 14)
  ) {
    next = recruitCampaignArmy(next, factionId);
    // Rekrutacja AI następuje na przełomie roku: armia rusza od razu.
    next = {
      ...next,
      armies: {
        ...next.armies,
        [factionId]: next.armies[factionId].map((army) =>
          army.fresh
            ? {
                ...army,
                fresh: false,
                movedThisTurn: false,
                movementPointsLeft: CAMPAIGN_MOVEMENT_POINTS,
              }
            : army,
        ),
      },
    };
  }
  for (let i = 0; i < 2; i += 1) {
    const weakest = [...next.armies[factionId]]
      .filter(
        (a) =>
          a.maxDeckSize < CAMPAIGN_ECONOMY.maxDeckSize &&
          a.lastCardPurchaseYear !== next.year,
      )
      .sort((a, b) => a.deckSize - b.deckSize)[0];
    if (!weakest) break;
    const offer = campaignCardShop(next, factionId, weakest.id)
      .filter(
        (candidate) =>
          candidate.owned < candidate.stock &&
          campaignPoints(next, factionId) >= candidate.cost + 7,
      )
      .sort((a, b) => b.str / b.cost - a.str / a.cost)[0];
    if (!offer) break;
    next = buyCampaignCard(next, factionId, weakest.id, offer.cardId);
  }
  return next;
}

/** Suma kar/bonusów siły kart z aktywnych plag i cudów w prowincji. */
export function regionalPowerDelta(
  state: CampaignState,
  provinceId: string,
): number {
  const total = state.regionalEffects
    .filter(
      (effect) =>
        effect.untilYear >= state.year &&
        effect.provinceIds.includes(provinceId),
    )
    .reduce((sum, effect) => sum + effect.powerDelta, 0);
  return Math.max(-2, Math.min(2, total));
}

/**
 * Historyczne plagi i cuda regionalne na nowy rok kampanii.
 * Plaga: armie w regionie tracą 2 karty, garnizony 1, karty mają karę
 * siły przez czas zarazy. Cud: armie losują kartę do talii, właściciele
 * prowincji regionu dostają 3 PW, karty mają bonus siły.
 */
export function applyRegionalEvents(state: CampaignState): CampaignState {
  let nextState: CampaignState = {
    ...state,
    regionalEffects: state.regionalEffects.filter(
      (effect) => effect.untilYear >= state.year,
    ),
  };
  for (const event of REGIONAL_EVENTS) {
    if (event.year !== state.year) continue;
    if (nextState.regionalEffects.some((effect) => effect.id === event.id)) {
      continue;
    }
    const provinceNames = event.provinceIds
      .map(
        (provinceId) =>
          CAMPAIGN_PROVINCES.find((province) => province.id === provinceId)
            ?.name ?? provinceId,
      )
      .join(', ');
    const armies = { ...nextState.armies };
    const garrisonDeck = { ...nextState.garrisonDeck };
    let rngState = nextState.rngState;
    const drawn: string[] = [];
    for (const factionId of Object.keys(armies) as CampaignFactionId[]) {
      armies[factionId] = armies[factionId].map((army) => {
        if (!event.provinceIds.includes(army.provinceId)) return army;
        if (event.kind === 'plague') {
          return { ...army, deckSize: Math.max(10, army.deckSize - 2) };
        }
        // Cud: losowanie karty nacji do talii (jeśli jest miejsce).
        if (
          factionId === 'barbarian' ||
          army.maxDeckSize >= CAMPAIGN_ECONOMY.maxDeckSize
        ) {
          return army;
        }
        const pool = CARD_DEFINITIONS.filter(
          (card) =>
            card.faction === factionId &&
            card.source === 'faction' &&
            card.str > 0 &&
            army.purchasedCards.filter((id) => id === card.id).length <
              campaignCardStock(card),
        );
        if (pool.length === 0) return army;
        const random = nextRandom(rngState);
        rngState = random.nextState;
        const card = pool[Math.floor(random.value * pool.length)];
        if (!card) return army;
        drawn.push(card.name);
        return {
          ...army,
          deckSize: army.deckSize + 1,
          maxDeckSize: army.maxDeckSize + 1,
          purchasedCards: [...army.purchasedCards, card.id],
        };
      });
    }
    if (event.kind === 'plague') {
      for (const provinceId of event.provinceIds) {
        garrisonDeck[provinceId] = Math.max(
          10,
          (garrisonDeck[provinceId] ?? CAMPAIGN_ECONOMY.garrisonDeckSize) - 1,
        );
      }
    }
    nextState = {
      ...nextState,
      armies,
      garrisonDeck,
      rngState,
      regionalEffects: [
        ...nextState.regionalEffects,
        {
          id: event.id,
          kind: event.kind,
          name: event.name,
          provinceIds: [...event.provinceIds],
          untilYear: event.year + event.durationYears - 1,
          powerDelta: event.powerDelta,
        },
      ],
    };
    if (event.kind === 'wonder') {
      const owners = new Set(
        event.provinceIds
          .map((provinceId) => nextState.ownership[provinceId])
          .filter(
            (factionId): factionId is CampaignPlayableFactionId =>
              factionId !== undefined && factionId !== 'barbarian',
          ),
      );
      for (const factionId of owners) {
        nextState = addVictoryPoints(nextState, factionId, 3);
      }
    }
    const icon = event.kind === 'plague' ? '☠️' : '✨';
    const effectText =
      event.kind === 'plague'
        ? `Armie w regionie tracą 2 karty z talii, a ich karty mają ${event.powerDelta} siły do ${event.year + event.durationYears - 1} r.`
        : `Armie w regionie losują kartę do talii${drawn.length ? ` (${drawn.join(', ')})` : ''}, właściciele prowincji +3 PW, karty +${event.powerDelta} siły do ${event.year + event.durationYears - 1} r.`;
    nextState = addCampaignLog(
      nextState,
      `${icon} ${event.name} (${provinceNames}). ${event.note} ${effectText}`,
    );
  }
  return nextState;
}

export function advanceCampaignTurn(state: CampaignState): CampaignState {
  assertNoPendingReward(state);
  if (state.isOver) throw new RangeError('Campaign is already over');
  const armiesAfterSieges: CampaignState['armies'] = {
    poland: [...state.armies.poland],
    france: [...state.armies.france],
    spain: [...state.armies.spain],
    ottoman: [...state.armies.ottoman],
    barbarian: [...state.armies.barbarian],
  };
  const garrisonDeck = { ...state.garrisonDeck };
  const sieges: CampaignSiege[] = [];
  for (const siege of state.sieges) {
    const attackerArmies = armiesAfterSieges[siege.attackerFactionId];
    const attackerIndex = attackerArmies.findIndex(
      (army) => army.id === siege.armyId,
    );
    if (
      attackerIndex < 0 ||
      state.ownership[siege.targetProvinceId] === siege.attackerFactionId
    ) {
      continue;
    }

    const attacker = attackerArmies[attackerIndex];
    if (!attacker) throw new RangeError('Could not resolve besieging army');
    attackerArmies[attackerIndex] = {
      ...attacker,
      deckSize: Math.max(10, attacker.deckSize - 1),
    };
    const defenderFactionId = state.ownership[siege.targetProvinceId];
    if (!defenderFactionId) {
      throw new RangeError(
        `Siege target has no owner: ${siege.targetProvinceId}`,
      );
    }
    const defenderArmies = armiesAfterSieges[defenderFactionId];
    const defenderIndex = defenderArmies.findIndex(
      (army) => army.provinceId === siege.targetProvinceId,
    );
    if (defenderIndex >= 0) {
      const defender = defenderArmies[defenderIndex];
      if (!defender) throw new RangeError('Could not resolve defending army');
      defenderArmies[defenderIndex] = {
        ...defender,
        deckSize: Math.max(10, defender.deckSize - 2),
      };
    } else {
      garrisonDeck[siege.targetProvinceId] = Math.max(
        10,
        (garrisonDeck[siege.targetProvinceId] ?? CAMPAIGN_ECONOMY.garrisonDeckSize) - 2,
      );
    }
    sieges.push({ ...siege, turns: siege.turns + 1 });
  }
  const besiegingArmyIds = new Set(sieges.map(({ armyId }) => armyId));
  const resetArmies = (
    factionId: CampaignFactionId,
    factionArmies: CampaignArmy[],
  ) =>
    factionArmies.map((army) => {
      const isBesieging = besiegingArmyIds.has(army.id);
      const recovered =
        army.movementPointsLeft < CAMPAIGN_MOVEMENT_POINTS ||
        isBesieging ||
        state.ownership[army.provinceId] !== factionId
          ? army
          : {
              ...army,
              moveStreak: 0,
              deckSize: Math.min(army.maxDeckSize, army.deckSize + 1),
            };
      return {
        ...recovered,
        movedThisTurn: false,
        movementPointsLeft: CAMPAIGN_MOVEMENT_POINTS,
      };
    });
  const armies: CampaignState['armies'] = {
    poland: resetArmies('poland', armiesAfterSieges.poland),
    france: resetArmies('france', armiesAfterSieges.france),
    spain: resetArmies('spain', armiesAfterSieges.spain),
    ottoman: resetArmies('ottoman', armiesAfterSieges.ottoman),
    barbarian: resetArmies('barbarian', armiesAfterSieges.barbarian),
  };
  const turn = state.turn + 1;
  const seasonIndex =
    (seasons.indexOf(state.startingSeason) + turn - 1) % seasons.length;
  const season = seasons[seasonIndex];
  if (!season) throw new RangeError('Could not determine campaign season');
  const truces = Object.fromEntries(
    Object.entries(state.truces)
      .map(([factionId, years]) => [factionId, (years ?? 0) - 1] as const)
      .filter(([, years]) => years > 0),
  ) as CampaignState['truces'];
  const expiredTruces = Object.entries(state.truces)
    .filter(([, years]) => (years ?? 0) === 1)
    .map(([factionId]) => factionId as CampaignFactionId);
  let nextState: CampaignState = {
    ...state,
    turn,
    year: 1649 + turn,
    season,
    selectedArmyId: null,
    armies,
    sieges,
    garrisonDeck,
    truces,
  };
  for (const factionId of expiredTruces) {
    nextState = addCampaignLog(
      nextState,
      `⚔️ Rozejm z frakcją ${factionDisplayName(factionId)} wygasł.`,
    );
  }
  nextState = applyRegionalEvents(nextState);
  // Dochód punktów zwycięstwa za miniony rok i wydatki AI.
  for (const factionId of playableFactionIds) {
    nextState = addVictoryPoints(
      nextState,
      factionId,
      campaignIncome(nextState, factionId),
    );
  }
  for (const factionId of playableFactionIds) {
    if (factionId !== nextState.playerFactionId) {
      nextState = aiSpendVictoryPoints(nextState, factionId);
    }
  }
  // Koniec czasu gry: wygrywa najwięcej punktów zwycięstwa.
  if (
    nextState.gameLengthYears > 0 &&
    nextState.turn > nextState.gameLengthYears &&
    !nextState.isOver
  ) {
    const winner = campaignStandings(nextState)[0];
    if (winner) {
      nextState = addCampaignLog(
        {
          ...nextState,
          isOver: true,
          campaignWinner: winner.factionId,
        },
        `🏆 Koniec ${nextState.gameLengthYears} lat kampanii. ${factionDisplayName(winner.factionId)} wygrywają z ${winner.points} PW i ${winner.provinces} prowincjami.`,
      );
    }
  }
  return nextState;
}
