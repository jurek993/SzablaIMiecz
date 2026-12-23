import type { CardDefinition } from '../content/cards';
import type { BattleActionResult, BattleRow, BattleState, CardInstance, DamageSource, PlayerId } from './battle';

export interface CardEffectContext {
  state: BattleState;
  actor: PlayerId;
  card: CardInstance;
  definition: CardDefinition;
  row: BattleRow;
  targetCardUid?: string;
  targetCardUids?: string[];
  volleyMode?: 'split' | 'single';
  targetPosition?: number;
  targetPositions?: number[];
  discardCardUid?: string;
  swapHandCardUid?: string;
  marketChoice?: 'powder' | 'scout';
  portChoice?: 'powder' | 'exchange' | 'skip';
  retaliationTargetUid?: string;
  dealDamage: (
    state: BattleState,
    target: PlayerId,
    row: BattleRow,
    cardUid: string,
    amount: number,
    fromSiegeEffect?: boolean,
    options?: {
      source?: DamageSource;
      bypassFortification?: boolean;
    },
  ) => BattleActionResult;
  dealRowDamage: (
    state: BattleState,
    target: PlayerId,
    row: BattleRow,
    cardUids: readonly string[],
    amount: number,
    options?: {
      source?: DamageSource;
      fromSiegeEffect?: boolean;
      bypassFortification?: boolean;
    },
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

