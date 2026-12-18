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
}

export interface RowScore {
  cardsSum: number;
  moraleDelta: number;
  terrainDelta: number;
  total: number;
  hasUnits: boolean;
}

const moraleDeltas = [-3, -1, 0, 1, 3] as const;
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

export function scoreCard(
  instance: CardInstance,
  options: ScoreOptions = {},
): number {
  const definition = getDefinition(instance);
  if (definition.special || definition.traitor) return 0;
  if (definition.ability === 'hist_dzik' && !options.includeDzik) return 0;
  if (definition.hero) return definition.str;

  return Math.max(1, definition.str + instance.bonus - instance.damage);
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
      (definition.ability !== 'hist_dzik' || options.includeDzik)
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
  const moraleLevel = Math.max(
    -2,
    Math.min(2, Math.round(side.morale[row] || 0)),
  );
  const moraleDelta = hasUnits ? moraleDeltas[moraleLevel + 2] : 0;

  return {
    cardsSum,
    moraleDelta,
    terrainDelta: 0,
    total: hasUnits ? Math.max(0, cardsSum + moraleDelta) : 0,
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
  if (definition.ability === 'hist_dzik' && !options.includeDzik) return 0;
  if (definition.hero) return definition.str;

  const weathered =
    (row === 'close' && state.weather.frost) ||
    (row === 'ranged' && state.weather.fog) ||
    (row === 'siege' && state.weather.rain);
  const baseStrength = weathered
    ? definition.minWeatherStr || 1
    : definition.str;
  const hornBonus =
    state.sides[playerId].horn[row] && state.sides[playerId].morale[row] > -2
      ? 2
      : 0;
  const rowDebuff = state.sides[playerId].rowDebuff[row];
  const spyCount = (['player', 'ai'] as const).reduce(
    (count, sideId) =>
      count +
      (['close', 'ranged', 'siege'] as const).reduce(
        (rowCount, boardRow) =>
          rowCount +
          state.sides[sideId].board[boardRow].filter(
            (card) => getDefinition(card).ability === 'spy',
          ).length,
        0,
      ),
    0,
  );
  const spySynergyBonus =
    definition.ability === 'spy_synergy' ? spyCount * 2 : 0;
  const spyPenalty =
    definition.ability === 'spy' && state.sides[playerId].factionId === 'france'
      ? 1
      : 0;

  return Math.max(
    1,
    baseStrength +
      instance.bonus +
      (instance.terrainPenalty || 0) -
      instance.damage -
      rowDebuff +
      hornBonus +
      spySynergyBonus -
      spyPenalty,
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
      (definition.ability !== 'hist_dzik' || options.includeDzik)
    );
  });
  const hasUnits = countedUnits.length > 0;
  const cardsSum = cards.reduce(
    (sum, instance) =>
      sum + scoreBattleCard(state, playerId, row, instance, options),
    0,
  );
  const moraleLevel = Math.max(
    -2,
    Math.min(2, Math.round(side.morale[row] || 0)),
  );
  const moraleDelta = hasUnits ? moraleDeltas[moraleLevel + 2] : 0;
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

  return {
    cardsSum,
    moraleDelta,
    terrainDelta,
    total: hasUnits
      ? Math.max(0, cardsSum + moraleDelta + terrainDelta)
      : 0,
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
