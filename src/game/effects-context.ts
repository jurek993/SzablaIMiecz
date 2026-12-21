import type { CardDefinition } from '../content/cards';
import type { BattleActionResult, BattleRow, BattleState, CardInstance, PlayerId } from './battle';

export interface CardEffectContext {
  state: BattleState;
  actor: PlayerId;
  card: CardInstance;
  definition: CardDefinition;
  row: BattleRow;
  targetCardUid?: string;
  targetCardUids?: string[];
  targetPosition?: number;
  targetPositions?: number[];
  discardCardUid?: string;
  swapHandCardUid?: string;
  marketChoice?: 'powder' | 'scout';
  portChoice?: 'powder' | 'exchange' | 'skip';
  dealDamage: (
    state: BattleState,
    target: PlayerId,
    row: BattleRow,
    cardUid: string,
    amount: number,
    fromSiegeEffect?: boolean,
  ) => BattleActionResult;
  adjustMorale: (
    state: BattleState,
    target: PlayerId,
    row: BattleRow,
    delta: number,
  ) => BattleActionResult;

}

export type CardEffectHandler = (
  context: CardEffectContext,
) => BattleActionResult;

