import { describe, expect, it } from 'vitest';
import {
  CARD_DEFINITIONS,
  CardDefinitionsSchema,
} from '../../src/content/cards';
import { getOptionalGraphicUrl } from '../../src/ui/artwork';
import { existsSync, readFileSync, statSync } from 'node:fs';

const ARTILLERY_AND_LOGISTICS_IDS = [
  'hist_pl_dziala_koronne',
  'hist_fr_bateria_krolewska',
  'hist_es_dziala_mediolanu',
  'hist_os_wielka_bombarda',
  'hist_nt_artyl_polowa',
  'hist_pl_wozy_amunicyjne',
  'hist_fr_konwoj_prochowy',
  'hist_es_magazyn_antwerpia',
  'hist_os_cebeci',
  'hist_nt_woz_beczki_prochu',
] as const;

const FORTIFICATION_IDS = [
  'hist_pl_jasna_gora',
  'hist_fr_linie_vaubana',
  'hist_es_tercio_szyk',
  'hist_os_tabor_janczarski',
  'hist_nt_tabor_wojenny',
] as const;

const MERCENARY_IDS = [
  'hist_pl_szkoci_koronne',
  'hist_fr_pulk_niemiecki',
  'hist_es_landsknechci',
  'hist_os_wolosi_hospodarscy',
  'hist_nt_kompania_najemna',
] as const;

const HIDDEN_ORDER_IDS = [
  'hist_pl_zasadzka_las',
  'hist_fr_pajeczyna_richelieu',
  'hist_es_emboscada',
  'hist_os_rajd_akinci',
  'hist_nt_falszywy_odwrot',
  'hist_nt_zwiad_podsluch',
] as const;

function readWebpDimensions(buffer: Buffer): { width: number; height: number } {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('Not a valid WebP file');
  }
  const chunk = buffer.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const width = 1 + buffer.readUIntLE(24, 3);
    const height = 1 + buffer.readUIntLE(27, 3);
    return { width, height };
  }
  if (chunk === 'VP8 ') {
    const width = buffer.readUInt16LE(26) & 0x3fff;
    const height = buffer.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunk === 'VP8L') {
    const bits = buffer.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  throw new Error(`Unsupported WebP chunk: ${chunk}`);
}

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

  it('bundles 478x640 WebP art above 20 KB for each of the 10 artillery and logistics cards', () => {
    for (const id of ARTILLERY_AND_LOGISTICS_IDS) {
      expect(CARD_DEFINITIONS.some((card) => card.id === id)).toBe(true);
      expect(getOptionalGraphicUrl(id)).toBeDefined();
      const fileUrl = new URL(`../../assets/graphics/${id}.webp`, import.meta.url);
      expect(existsSync(fileUrl)).toBe(true);
      expect(statSync(fileUrl).size).toBeGreaterThan(20_000);
      expect(readWebpDimensions(readFileSync(fileUrl))).toEqual({ width: 478, height: 640 });
    }
  });

  it('bundles 478x640 WebP art above 20 KB for each of the 5 fortification cards', () => {
    for (const id of FORTIFICATION_IDS) {
      const def = CARD_DEFINITIONS.find((card) => card.id === id);
      expect(def).toBeDefined();
      expect(def?.fortification).toBe(true);
      expect(getOptionalGraphicUrl(id)).toBeDefined();
      const fileUrl = new URL(`../../assets/graphics/${id}.webp`, import.meta.url);
      expect(existsSync(fileUrl)).toBe(true);
      expect(statSync(fileUrl).size).toBeGreaterThan(20_000);
      expect(readWebpDimensions(readFileSync(fileUrl))).toEqual({ width: 478, height: 640 });
    }
  });

  it('bundles 478x640 WebP art above 20 KB for each of the 5 mercenary cards', () => {
    for (const id of MERCENARY_IDS) {
      const def = CARD_DEFINITIONS.find((card) => card.id === id);
      expect(def).toBeDefined();
      expect(def?.mercenary).toBe(true);
      expect(getOptionalGraphicUrl(id)).toBeDefined();
      const fileUrl = new URL(`../../assets/graphics/${id}.webp`, import.meta.url);
      expect(existsSync(fileUrl)).toBe(true);
      expect(statSync(fileUrl).size).toBeGreaterThan(20_000);
      expect(readWebpDimensions(readFileSync(fileUrl))).toEqual({ width: 478, height: 640 });
    }
  });

  it('bundles 478x640 WebP art above 20 KB for each of the 6 hidden order and recon cards', () => {
    for (const id of HIDDEN_ORDER_IDS) {
      const def = CARD_DEFINITIONS.find((card) => card.id === id);
      expect(def).toBeDefined();
      expect(Boolean(def?.hiddenOrder || def?.hiddenOrderCounter)).toBe(true);
      expect(getOptionalGraphicUrl(id)).toBeDefined();
      const fileUrl = new URL(`../../assets/graphics/${id}.webp`, import.meta.url);
      expect(existsSync(fileUrl)).toBe(true);
      expect(statSync(fileUrl).size).toBeGreaterThan(20_000);
      expect(readWebpDimensions(readFileSync(fileUrl))).toEqual({ width: 478, height: 640 });
    }
  });

  it('removes legacy JPG engravings replaced by WebP artillery art', () => {
    for (const id of [
      'hist_pl_dziala_koronne',
      'hist_fr_bateria_krolewska',
      'hist_es_dziala_mediolanu',
      'hist_os_wielka_bombarda',
      'hist_nt_artyl_polowa',
    ]) {
      expect(existsSync(new URL(`../../assets/graphics/${id}.jpg`, import.meta.url))).toBe(false);
    }
  });
});
