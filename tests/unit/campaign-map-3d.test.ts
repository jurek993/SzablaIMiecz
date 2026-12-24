import { describe, expect, it } from 'vitest';
import {
  campaignMapHeightAt,
  campaignMapWorldPosition,
  campaignProvinceMapPosition,
} from '../../src/ui/campaign-map-3d';
import { CAMPAIGN_PROVINCES } from '../../src/content/campaign';

describe('campaign 3D relief map', () => {
  it('places the sea below the land', () => {
    // Atlantyk na zachód od Iberii kontra nizina pod Warszawą.
    expect(campaignMapHeightAt(0.12, 0.62)).toBeLessThan(0);
    expect(campaignMapHeightAt(572 / 900, 324 / 600)).toBeGreaterThan(0);
  });

  it('raises real mountain ranges above the surrounding lowlands', () => {
    const alps = campaignMapHeightAt(0.515, 0.668);
    const poValley = campaignMapHeightAt(0.5, 0.715);
    const pyrenees = campaignMapHeightAt(0.372, 0.705);
    const aquitaine = campaignMapHeightAt(0.36, 0.66);
    const carpathians = campaignMapHeightAt(0.64, 0.592);
    const polishLowland = campaignMapHeightAt(0.61, 0.53);
    expect(alps).toBeGreaterThan(poValley + 0.05);
    expect(pyrenees).toBeGreaterThan(aquitaine + 0.04);
    expect(carpathians).toBeGreaterThan(polishLowland + 0.04);
  });

  it('is deterministic', () => {
    expect(campaignMapHeightAt(0.47, 0.67)).toBe(
      campaignMapHeightAt(0.47, 0.67),
    );
  });

  it('projects every province onto the relief table', () => {
    for (const province of CAMPAIGN_PROVINCES) {
      const [mapX, mapY] = campaignProvinceMapPosition(province.id);
      const [x, y, z] = campaignMapWorldPosition(mapX, mapY);
      expect(x).toBeGreaterThanOrEqual(-1.5);
      expect(x).toBeLessThanOrEqual(1.5);
      expect(z).toBeGreaterThanOrEqual(-1);
      expect(z).toBeLessThanOrEqual(1);
      expect(y).toBeGreaterThan(0);
    }
  });
});
