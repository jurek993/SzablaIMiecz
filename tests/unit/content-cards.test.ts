import { describe, expect, it } from 'vitest';
import {
  CARD_DEFINITIONS,
  CardDefinitionsSchema,
} from '../../src/content/cards';
import { getOptionalGraphicUrl } from '../../src/ui/artwork';
import { statSync } from 'node:fs';

describe('card definitions', () => {
  it('contains valid cards with unique ids', () => {
    expect(CardDefinitionsSchema.parse(CARD_DEFINITIONS)).toEqual(CARD_DEFINITIONS);
  });

  it('rejects duplicate ids while validating all supplied definitions', () => {
    const duplicateIds = CARD_DEFINITIONS.map((card) => ({ ...card }));
    duplicateIds[1] = { ...duplicateIds[1], id: duplicateIds[0].id };

    expect(
      CardDefinitionsSchema.safeParse(duplicateIds).success,
    ).toBe(false);
    expect(CardDefinitionsSchema.parse(CARD_DEFINITIONS)).toEqual(CARD_DEFINITIONS);
  });

  it('resolves bundled artwork for each new artillery card', () => {
    for (const id of [
      'hist_pl_dziala_koronne',
      'hist_fr_bateria_krolewska',
      'hist_es_dziala_mediolanu',
      'hist_os_wielka_bombarda',
      'hist_nt_artyl_polowa',
    ]) {
      expect(getOptionalGraphicUrl(id)).toBeDefined();
    }
  });

  it('bundles a real image above 10 KB for every logistics card', () => {
    for (const id of CARD_DEFINITIONS.filter((card) => card.logistics).map((card) => card.id)) {
      expect(getOptionalGraphicUrl(id)).toBeDefined();
      expect(statSync(new URL(`../../assets/graphics/${id}.webp`, import.meta.url)).size).toBeGreaterThan(10_000);
    }
  });
});
