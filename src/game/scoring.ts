import { CARD_DEFINITIONS } from '../content/cards';
import type {
  BattleRow,
  BattleSideState,
  BattleState,
  CardInstance,
  PlayerId,
} from './battle';

export interface ScoreOptions {
  includeDzik?: boolean;
  includeDzikUids?: ReadonlySet<string>;
}

export interface RowScore {
  cardsSum: number;
  moraleDelta: number;
  terrainDelta: number;
  total: number;
  hasUnits: boolean;
}

const moraleInfoByLevel = [
  { level: -2, name: 'Panika', delta: -3 },
  { level: -1, name: 'Chwiejne', delta: -1 },
  { level: 0, name: 'Stabilne', delta: 0 },
  { level: 1, name: 'Pewne', delta: 1 },
  { level: 2, name: 'Zapał', delta: 3 },
] as const;
export type MoraleInfo = (typeof moraleInfoByLevel)[number];

export function getMoraleInfo(level: number): MoraleInfo {
  const normalizedLevel = Math.max(-2, Math.min(2, Math.round(level || 0)));
  const info = moraleInfoByLevel[normalizedLevel + 2];
  if (!info) throw new RangeError(`Unknown morale level: ${level}`);
  return info;
}

const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);

function getDefinition(instance: CardInstance) {
  const definition = cardDefinitions.get(instance.definitionId);
  if (!definition) {
    throw new RangeError(`Unknown card definition: ${instance.definitionId}`);
  }
  return definition;
}

function shouldCountDzik(instance: CardInstance, options: ScoreOptions): boolean {
  if (options.includeDzikUids) {
    return options.includeDzikUids.has(instance.uid);
  }
  return options.includeDzik === true;
}

interface BattleScoringEffectContext {
  state: BattleState;
  playerId: PlayerId;
  row: BattleRow;
  instance: CardInstance;
  baseStrength: number;
  sourcePlayerId: PlayerId;
  sourceRow: BattleRow;
  source: CardInstance;
}

type BattleScoringEffect = (context: BattleScoringEffectContext) => number;

function isBattleRowWeathered(state: BattleState, row: BattleRow): boolean {
  return (
    (row === 'close' && state.weather.frost) ||
    (row === 'ranged' && state.weather.fog) ||
    (row === 'siege' && state.weather.rain)
  );
}

function isAdjacentScoringSource({
  state,
  playerId,
  row,
  instance,
  sourcePlayerId,
  sourceRow,
  source,
}: BattleScoringEffectContext): boolean {
  if (sourcePlayerId !== playerId || sourceRow !== row) return false;
  const cards = state.sides[playerId].board[row];
  const targetIndex = cards.findIndex((card) => card.uid === instance.uid);
  const sourceIndex = cards.findIndex((card) => card.uid === source.uid);
  return targetIndex >= 0 && Math.abs(targetIndex - sourceIndex) === 1;
}

const battleScoringEffects = new Map<string, BattleScoringEffect>([
  [
    'morale',
    ({ state, playerId, row, instance, sourcePlayerId, sourceRow, source }) =>
      sourcePlayerId === playerId &&
      sourceRow === row &&
      source.uid !== instance.uid &&
      !isBattleRowWeathered(state, row)
        ? 1
        : 0,
  ],
  [
    'row_synergy',
    ({ state, playerId, row, instance, sourcePlayerId, sourceRow, source }) => {
      if (
        sourcePlayerId !== playerId ||
        sourceRow !== row ||
        source.uid !== instance.uid ||
        isBattleRowWeathered(state, row)
      ) {
        return 0;
      }
      return Math.max(
        0,
        state.sides[playerId].board[row].filter(
          (card) => card.uid !== instance.uid,
        ).length,
      );
    },
  ],
  [
    'bond',
    ({
      state,
      playerId,
      row,
      instance,
      baseStrength,
      sourcePlayerId,
      sourceRow,
      source,
    }) => {
      if (
        sourcePlayerId !== playerId ||
        sourceRow !== row ||
        source.uid !== instance.uid
      ) {
        return 0;
      }
      const definition = getDefinition(instance);
      if (!definition.bondKey) return 0;
      const copies = state.sides[playerId].board[row].filter((card) => {
        const bondedDefinition = getDefinition(card);
        return (
          bondedDefinition.ability === 'bond' &&
          bondedDefinition.bondKey === definition.bondKey
        );
      }).length;
      return copies > 1 ? baseStrength * (copies - 1) : 0;
    },
  ],
  [
    'spy_synergy',
    ({ state, playerId, instance, sourcePlayerId, source }) => {
      if (
        sourcePlayerId !== playerId ||
        source.uid !== instance.uid ||
        getDefinition(instance).ability !== 'spy_synergy'
      ) {
        return 0;
      }
      const spyCount = (['player', 'ai'] as const).reduce(
        (count, sideId) =>
          count +
          (['close', 'ranged', 'siege'] as const).reduce(
            (rowCount, row) =>
              rowCount +
              state.sides[sideId].board[row].filter(
                (card) => getDefinition(card).ability === 'spy',
              ).length,
            0,
          ),
        0,
      );
      return spyCount * 2;
    },
  ],
  [
    'spy',
    ({ state, playerId, instance, sourcePlayerId, source }) =>
      sourcePlayerId === playerId &&
      source.uid === instance.uid &&
      getDefinition(instance).ability === 'spy' &&
      state.sides[playerId].factionId === 'france'
        ? -1
        : 0,
  ],
  [
    'hist_tabor',
    (context) => (isAdjacentScoringSource(context) ? 1 : 0),
  ],
  [
    'hist_kociol',
    (context) =>
      isAdjacentScoringSource(context) &&
      (getDefinition(context.instance).subTags?.includes('piechota') ||
        getDefinition(context.instance).subTags?.includes('janczarzy'))
        ? 1
        : 0,
  ],
  [
    'hist_wybraniecka',
    ({ state, playerId, instance, sourcePlayerId, source }) => {
      if (sourcePlayerId !== playerId || source.uid !== instance.uid) return 0;
      return (['close', 'ranged', 'siege'] as const).some((row) =>
        state.sides[playerId].board[row].some((card) =>
          getDefinition(card).subTags?.includes('oficer'),
        ),
      )
        ? 1
        : 0;
    },
  ],
  [
    'hist_tercio_flandes',
    ({ state, playerId, instance, sourcePlayerId, source }) => {
      if (sourcePlayerId !== playerId || source.uid !== instance.uid) return 0;
      return (['close', 'ranged'] as const).some((row) =>
        state.sides[playerId].board[row].some(
          (card) =>
            card.uid !== instance.uid &&
            getDefinition(card).subTags?.some((tag) =>
              ['pikinierzy', 'arkebuzerzy'].includes(tag),
            ),
        ),
      )
        ? 1
        : 0;
    },
  ],
  [
    'hist_kozacy_zap',
    ({ state, playerId, instance, sourcePlayerId, source }) =>
      sourcePlayerId === playerId &&
      source.uid === instance.uid &&
      (state.terrainId === 'river' || state.terrainId === 'forest')
        ? 2
        : 0,
  ],
  [
    'hist_alba',
    ({ state, playerId, row, sourcePlayerId, sourceRow, source }) => {
      if (
        sourcePlayerId === playerId ||
        row !== 'ranged' ||
        sourceRow !== 'ranged'
      ) {
        return 0;
      }
      const firstAlba = state.sides[sourcePlayerId].board.ranged.find(
        (card) => getDefinition(card).ability === 'hist_alba',
      );
      return firstAlba?.uid === source.uid ? -1 : 0;
    },
  ],
  [
    'hist_kordecki',
    ({ state, playerId, row, sourcePlayerId, sourceRow, source }) => {
      if (
        state.terrainId !== 'fortress' ||
        sourcePlayerId !== playerId ||
        row !== 'ranged' ||
        sourceRow !== 'ranged'
      ) {
        return 0;
      }
      const firstKordecki = state.sides[playerId].board.ranged.find(
        (card) => getDefinition(card).ability === 'hist_kordecki',
      );
      return firstKordecki?.uid === source.uid ? 1 : 0;
    },
  ],
  [
    'hist_vauban',
    ({ state, playerId, row, sourcePlayerId, sourceRow, source }) => {
      if (
        state.terrainId !== 'fortress' ||
        sourcePlayerId !== playerId ||
        row !== 'siege' ||
        sourceRow !== 'siege'
      ) {
        return 0;
      }
      const firstVauban = state.sides[playerId].board.siege.find(
        (card) => getDefinition(card).ability === 'hist_vauban',
      );
      return firstVauban?.uid === source.uid ? 1 : 0;
    },
  ],
  [
    'mercenary_es',
    ({ state, playerId, row, instance, sourcePlayerId, source }) =>
      sourcePlayerId === playerId &&
      source.uid === instance.uid &&
      state.sides[playerId].morale[row] >= 2
        ? 2
        : 0,
  ],
]);

function getBattleScoringEffectModifier(
  state: BattleState,
  playerId: PlayerId,
  row: BattleRow,
  instance: CardInstance,
  baseStrength: number,
): number {
  let modifier = 0;
  for (const sourcePlayerId of ['player', 'ai'] as const) {
    for (const sourceRow of ['close', 'ranged', 'siege'] as const) {
      for (const source of state.sides[sourcePlayerId].board[sourceRow]) {
        const handler = battleScoringEffects.get(
          getDefinition(source).ability,
        );
        if (!handler) continue;
        modifier += handler({
          state,
          playerId,
          row,
          instance,
          baseStrength,
          sourcePlayerId,
          sourceRow,
          source,
        });
      }
    }
  }
  return modifier;
}

export function scoreCard(
  instance: CardInstance,
  options: ScoreOptions = {},
): number {
  const definition = getDefinition(instance);
  if (definition.special || definition.traitor) return 0;
  if (
    definition.ability === 'hist_dzik' &&
    !shouldCountDzik(instance, options)
  ) {
    return 0;
  }
  if (definition.hero) return definition.str;

  const waveringDelta = instance.wavering ? -2 : 0;
  return Math.max(
    1,
    definition.str + instance.bonus + waveringDelta - instance.damage,
  );
}

export function scoreRow(
  side: BattleSideState,
  row: BattleRow,
  options: ScoreOptions = {},
): RowScore {
  const cards = side.board[row];
  const hasUnits = cards.some((instance) => {
    const definition = getDefinition(instance);
    return (
      !definition.special &&
      !definition.traitor &&
      (definition.ability !== 'hist_dzik' ||
        shouldCountDzik(instance, options))
    );
  });
  const cardsSum = cards.reduce(
    (sum, instance) => {
      const strength = scoreCard(instance, options);
      if (strength === 0 || getDefinition(instance).hero) return sum + strength;
      return sum + Math.max(1, strength - (side.rowDebuff[row] || 0));
    },
    0,
  );
  const moraleDelta = hasUnits ? getMoraleInfo(side.morale[row]).delta : 0;
  const rowBonus = side.rowBonus?.[row] ?? 0;

  return {
    cardsSum,
    moraleDelta,
    terrainDelta: 0,
    total: Math.max(0, (hasUnits ? cardsSum + moraleDelta : 0) + rowBonus),
    hasUnits,
  };
}

export function scoreBattleCard(
  state: BattleState,
  playerId: PlayerId,
  row: BattleRow,
  instance: CardInstance,
  options: ScoreOptions = {},
): number {
  const definition = getDefinition(instance);
  if (definition.special || definition.traitor) return 0;
  if (
    definition.ability === 'hist_dzik' &&
    !shouldCountDzik(instance, options)
  ) {
    return 0;
  }
  if (definition.hero) return definition.str;

  const weathered = isBattleRowWeathered(state, row);
  const baseStrength = weathered
    ? definition.minWeatherStr || 1
    : definition.str;
  const hornBonus =
    state.sides[playerId].horn[row] && state.sides[playerId].morale[row] > -2
      ? 2
      : 0;
  const rowDebuff = state.sides[playerId].rowDebuff[row];
  const waveringDelta = instance.wavering ? -2 : 0;
  const battleScoringModifier = getBattleScoringEffectModifier(
    state,
    playerId,
    row,
    instance,
    baseStrength,
  );

  return Math.max(
    1,
    baseStrength +
      instance.bonus +
      waveringDelta +
      (instance.terrainPenalty || 0) -
      instance.damage -
      rowDebuff +
      hornBonus +
      battleScoringModifier,
  );
}

export function scoreBattleRow(
  state: BattleState,
  playerId: PlayerId,
  row: BattleRow,
  options: ScoreOptions = {},
): RowScore {
  const side = state.sides[playerId];
  const cards = side.board[row];
  const countedUnits = cards.filter((instance) => {
    const definition = getDefinition(instance);
    return (
      !definition.special &&
      !definition.traitor &&
      (definition.ability !== 'hist_dzik' ||
        shouldCountDzik(instance, options))
    );
  });
  const hasUnits = countedUnits.length > 0;
  const cardsSum = cards.reduce(
    (sum, instance) =>
      sum + scoreBattleCard(state, playerId, row, instance, options),
    0,
  );
  const moraleDelta = hasUnits ? getMoraleInfo(side.morale[row]).delta : 0;
  let terrainDelta = 0;

  if (state.terrainId === 'plain' && row === 'close' && cards.length >= 2) {
    terrainDelta = 3;
  } else if (
    (state.terrainId === 'river' || state.terrainId === 'fortress') &&
    row === 'ranged'
  ) {
    terrainDelta = Math.min(
      3,
      countedUnits.filter(
        (instance) => !getDefinition(instance).hero,
      ).length,
    );
  }

  const rowBonus = side.rowBonus?.[row] ?? 0;

  return {
    cardsSum,
    moraleDelta,
    terrainDelta,
    total: Math.max(
      0,
      (hasUnits ? cardsSum + moraleDelta + terrainDelta : 0) + rowBonus,
    ),
    hasUnits,
  };
}

export function scoreSide(
  side: BattleSideState,
  options: ScoreOptions = {},
): number {
  return (['close', 'ranged', 'siege'] as const).reduce(
    (sum, row) => sum + scoreRow(side, row, options).total,
    0,
  );
}

export function scoreBattleSide(
  state: BattleState,
  playerId: PlayerId,
  options: ScoreOptions = {},
): number {
  return (['close', 'ranged', 'siege'] as const).reduce(
    (sum, row) => sum + scoreBattleRow(state, playerId, row, options).total,
    0,
  );
}

export function getBattleWinner(
  state: BattleState,
  scores?: Record<PlayerId, number>,
): PlayerId | 'draw' {
  if (state.roundResult) return state.roundResult.winner;
  const resolvedScores = scores ?? {
    player: scoreBattleSide(state, 'player', { includeDzik: true }),
    ai: scoreBattleSide(state, 'ai', { includeDzik: true }),
  };
  const playerScore = resolvedScores.player;
  const aiScore = resolvedScores.ai;
  if (playerScore > aiScore) return 'player';
  if (aiScore > playerScore) return 'ai';
  const playerIsFrance = state.sides.player.factionId === 'france';
  const aiIsFrance = state.sides.ai.factionId === 'france';
  if (playerIsFrance !== aiIsFrance) return playerIsFrance ? 'player' : 'ai';
  return 'draw';
}
