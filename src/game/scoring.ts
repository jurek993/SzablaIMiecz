import { CARD_DEFINITIONS } from '../content/cards';
import type { BattleRow, BattleSideState, CardInstance } from './battle';

export interface ScoreOptions {
  includeDzik?: boolean;
}

export interface RowScore {
  cardsSum: number;
  total: number;
  hasUnits: boolean;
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
    (sum, instance) => sum + scoreCard(instance, options),
    0,
  );

  return {
    cardsSum,
    total: hasUnits ? cardsSum : 0,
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
