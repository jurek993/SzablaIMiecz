import { FACTION_DEFINITIONS } from '../content/factions';
import {
  CAMPAIGN_PROVINCES,
  type CampaignProvince,
} from '../content/campaign';
import { shuffleWithSeed } from './rng';

export type CampaignFactionId =
  | 'poland'
  | 'france'
  | 'spain'
  | 'ottoman'
  | 'barbarian';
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

export interface CampaignState {
  seed: number;
  rngState: number;
  playerFactionId: CampaignPlayableFactionId;
  difficulty: CampaignDifficulty;
  startMode: CampaignStartMode;
  startingSeason: CampaignSeason;
  season: CampaignSeason;
  year: number;
  turn: number;
  ownership: Record<string, CampaignFactionId>;
  conquests: Partial<Record<CampaignFactionId, number>>;
  armies: Record<CampaignFactionId, CampaignArmy[]>;
  selectedArmyId: string | null;
  isOver: boolean;
}

export interface CreateCampaignOptions {
  playerFactionId?: CampaignPlayableFactionId;
  difficulty?: CampaignDifficulty;
  startMode?: CampaignStartMode;
  startingSeason?: CampaignSeason;
  leaderIndex?: number;
}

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

function assertSeed(seed: number): void {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError('Campaign seed must be an unsigned 32-bit integer');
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
    selectedArmyId: null,
    isOver: false,
  };
}

export function campaignProvince(state: CampaignState, provinceId: string) {
  return findProvince(CAMPAIGN_PROVINCES, provinceId);
}
