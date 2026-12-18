import { describe, expect, it } from 'vitest';
import {
  CARD_DEFINITIONS,
  CardDefinitionsSchema,
} from '../../src/content/cards';

describe('card definitions', () => {
  it('contains 94 valid cards with unique ids', () => {
    expect(CARD_DEFINITIONS).toHaveLength(94);
    expect(CardDefinitionsSchema.parse(CARD_DEFINITIONS)).toEqual(CARD_DEFINITIONS);
  });

  it('rejects duplicate ids and an incomplete card list', () => {
    const duplicateIds = CARD_DEFINITIONS.map((card) => ({ ...card }));
    duplicateIds[1] = { ...duplicateIds[1], id: duplicateIds[0].id };

    expect(
      CardDefinitionsSchema.safeParse(duplicateIds).success,
    ).toBe(false);
    expect(CardDefinitionsSchema.safeParse(CARD_DEFINITIONS.slice(1)).success).toBe(
      false,
    );
  });
});
