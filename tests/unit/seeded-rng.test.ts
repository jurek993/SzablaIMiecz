import { describe, expect, it } from 'vitest';
import { nextRandom, shuffleWithSeed } from '../../src/game/rng';

describe('seeded RNG', () => {
  it('produces the stable Mulberry32 value and next state', () => {
    expect(nextRandom(1)).toEqual({
      value: 0.6270739405881613,
      nextState: 1831565814,
    });
  });

  it('shuffles deterministically without mutating its input', () => {
    const cards = ['a', 'b', 'c', 'd', 'e'];
    const original = [...cards];

    const first = shuffleWithSeed(cards, 17);
    const replay = shuffleWithSeed(cards, 17);

    expect(first).toEqual(replay);
    expect(first.items).toHaveLength(cards.length);
    expect([...first.items].sort()).toEqual([...cards].sort());
    expect(cards).toEqual(original);
  });

  it('rejects invalid seeds', () => {
    expect(() => nextRandom(-1)).toThrow(RangeError);
    expect(() => shuffleWithSeed([], 1.5)).toThrow(RangeError);
  });
});
