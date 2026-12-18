const UINT32_MAX = 0xffff_ffff;
const MULBERRY_INCREMENT = 0x6d2b79f5;
const UINT32_RANGE = 0x1_0000_0000;

export interface RandomStep {
  value: number;
  nextState: number;
}

export interface SeededShuffle<T> {
  items: T[];
  nextState: number;
}

function assertRngState(state: number): void {
  if (!Number.isInteger(state) || state < 0 || state > UINT32_MAX) {
    throw new RangeError('RNG state must be an unsigned 32-bit integer');
  }
}

export function nextRandom(state: number): RandomStep {
  assertRngState(state);

  const nextState = (state + MULBERRY_INCREMENT) >>> 0;
  let value = Math.imul(nextState ^ (nextState >>> 15), nextState | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  value = (value ^ (value >>> 14)) >>> 0;

  return { value: value / UINT32_RANGE, nextState };
}

export function shuffleWithSeed<T>(
  items: readonly T[],
  seed: number,
): SeededShuffle<T> {
  assertRngState(seed);

  const shuffled = [...items];
  let nextState = seed;

  for (let index = shuffled.length - 1; index > 0; index--) {
    const step = nextRandom(nextState);
    nextState = step.nextState;
    const swapIndex = Math.floor(step.value * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [
      shuffled[swapIndex],
      shuffled[index],
    ];
  }

  return { items: shuffled, nextState };
}
