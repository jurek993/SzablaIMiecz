import { z } from 'zod';
import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import {
  CampaignFactionIdSchema,
  CAMPAIGN_EDGES,
  CAMPAIGN_PROVINCES,
  type CampaignProvince,
} from '../content/campaign';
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
  movedThisTurn: boolean;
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
}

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
    deckSize: z.number().int().min(10).max(20),
    movedThisTurn: z.boolean(),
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
            deckSize: z.number().int().min(10).max(20),
            retreatProvinceId: z.string().min(1).optional(),
          }).strict(),
        ),
      })
      .strict()
      .nullable()
      .default(null),
    selectedArmyId: z.string().min(1).nullable(),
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
    deckSize: 20,
    movedThisTurn: false,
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
    isOver: false,
  };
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

export function getAvailableCampaignMoves(
  state: CampaignState,
): string[] {
  if (state.pendingReward) return [];
  if (!state.selectedArmyId) return [];
  const army = state.armies[state.playerFactionId].find(
    (candidate) => candidate.id === state.selectedArmyId,
  );
  if (!army || army.movedThisTurn || state.isOver) return [];
  const neighbors = adjacency.get(army.provinceId);
  if (!neighbors) return [];
  return CAMPAIGN_PROVINCES.filter(({ id }) => neighbors.has(id)).map(
    ({ id }) => id,
  );
}

function moveArmy(army: CampaignArmy): CampaignArmy {
  const moveStreak = army.moveStreak + 1;
  return {
    ...army,
    movedThisTurn: true,
    moveStreak,
    deckSize:
      moveStreak > 3 ? Math.max(12, army.deckSize - 1) : army.deckSize,
  };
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
  if (army.movedThisTurn) {
    throw new RangeError(`Campaign army has already moved this year: ${armyId}`);
  }
  const targetProvince = findProvince(CAMPAIGN_PROVINCES, targetProvinceId);
  if (!adjacency.get(army.provinceId)?.has(targetProvinceId)) {
    throw new RangeError(
      `Campaign provinces are not connected: ${army.provinceId}/${targetProvinceId}`,
    );
  }

  const movedArmy = moveArmy(army);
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
        defenderArmy?.deckSize ?? state.garrisonDeck[targetProvinceId] ?? 14,
      defenderHasArmy: defenderArmy !== undefined,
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
      ...moveArmy(army),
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
  return {
    ...updateArmy(state, factionId, {
      ...army,
      movedThisTurn: true,
    }),
    selectedArmyId: null,
    sieges,
  };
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
    return { ...state, lastBattleReport: { winner: 'draw', losses: [] } };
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
    const attackerDeckSize = Math.max(14, attackerArmy.deckSize - 2);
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
              ? { ...army, deckSize: Math.max(16, army.deckSize - 1) }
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
        deckSize: Math.max(16, defenderArmy.deckSize - 1),
        retreatProvinceId: defenderArmy.provinceId,
      });
    }
    return {
      ...state,
      rngState,
      armies,
      lastBattleReport: { winner: battle.defenderFactionId, losses },
    };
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
              deckSize: Math.max(16, army.deckSize - 1),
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
      const baseDeckSize = Math.max(14, army.deckSize - 2);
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
  const maxArmies = battle.attackerFactionId === 'barbarian' ? 5 : 2;
  const conquestCount = conquests[battle.attackerFactionId] ?? 0;
  const requiresNewArmy =
    conquestCount >= 2 &&
    armies[battle.attackerFactionId].length < maxArmies &&
    (battle.attackerFactionId !== 'barbarian' || conquestCount % 2 === 0);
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
  return {
    ...state,
    rngState: reward.rngState,
    ownership,
    conquests,
    armies,
    sieges: state.sieges.filter(
      (siege) =>
        siege.targetProvinceId !== battle.targetProvinceId &&
        siege.armyId !== battle.attackerArmyId,
    ),
    pendingReward: reward.pendingReward,
    isOver,
    lastBattleReport: { winner: battle.attackerFactionId, losses },
  };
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
        (garrisonDeck[siege.targetProvinceId] ?? 14) - 2,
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
        army.movedThisTurn ||
        isBesieging ||
        state.ownership[army.provinceId] !== factionId
          ? army
          : {
              ...army,
              moveStreak: 0,
              deckSize: Math.min(20, army.deckSize + 1),
            };
      return { ...recovered, movedThisTurn: false };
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
  return {
    ...state,
    turn,
    year: 1649 + turn,
    season,
    selectedArmyId: null,
    armies,
    sieges,
    garrisonDeck,
  };
}
