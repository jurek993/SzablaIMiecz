import {
  CAMPAIGN_PROVINCES,
  type CampaignProvinceFactionId,
} from '../content/campaign';
import { CAMPAIGN_TERRITORY_GRID } from '../content/campaign-territory-grid';

export const campaignTerritoryColors: Record<
  CampaignProvinceFactionId,
  { fill: string; border: string }
> = {
  poland: { fill: '#e01e14', border: '#ff5a4d' },
  france: { fill: '#1450d8', border: '#5b93ff' },
  spain: { fill: '#f2b705', border: '#ffd94d' },
  ottoman: { fill: '#0d8a43', border: '#3fd47c' },
  barbarian: { fill: '#8c5a36', border: '#e5b084' },
};

function isCampaignProvinceFactionId(
  factionId: string | undefined,
): factionId is CampaignProvinceFactionId {
  return (
    factionId !== undefined &&
    Object.hasOwn(campaignTerritoryColors, factionId)
  );
}

export function territoryFactionId(
  factionId: string | undefined,
): CampaignProvinceFactionId {
  if (!isCampaignProvinceFactionId(factionId)) {
    throw new RangeError(
      `Unknown campaign territory owner: ${String(factionId)}`,
    );
  }
  return factionId;
}

function decodeCampaignTerritoryGrid(): Int8Array {
  const { columns, rows, provinceIds, runs } = CAMPAIGN_TERRITORY_GRID;
  const cellCount = columns * rows;
  const cells = new Int8Array(cellCount);
  let cursor = 0;

  if (
    provinceIds.length !== CAMPAIGN_PROVINCES.length ||
    provinceIds.some(
      (provinceId, index) => provinceId !== CAMPAIGN_PROVINCES[index]?.id,
    )
  ) {
    throw new Error('Campaign territory raster does not match province order.');
  }

  for (const encodedRun of runs.split(',')) {
    const separator = encodedRun.indexOf(':');
    if (separator < 0) {
      throw new SyntaxError(`Invalid campaign territory run: ${encodedRun}`);
    }

    const provinceIndex = Number(encodedRun.slice(0, separator));
    const runLength = Number(encodedRun.slice(separator + 1));
    if (
      !Number.isInteger(provinceIndex) ||
      provinceIndex < -1 ||
      provinceIndex >= provinceIds.length ||
      !Number.isInteger(runLength) ||
      runLength < 1 ||
      cursor + runLength > cellCount
    ) {
      throw new RangeError(`Invalid campaign territory run: ${encodedRun}`);
    }

    cells.fill(provinceIndex, cursor, cursor + runLength);
    cursor += runLength;
  }

  if (cursor !== cellCount) {
    throw new RangeError(
      `Campaign territory raster has ${cursor} cells; expected ${cellCount}.`,
    );
  }
  return cells;
}

export const campaignTerritoryCells = decodeCampaignTerritoryGrid();
