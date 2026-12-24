import { describe, expect, it } from 'vitest';
import {
  COMMANDER_DEFINITIONS,
  CommanderDefinitionsSchema,
  FACTION_DEFINITIONS,
  FactionDefinitionsSchema,
} from '../../src/content/factions';
import {
  TERRAIN_DEFINITIONS,
  TerrainDefinitionsSchema,
} from '../../src/content/terrains';

describe('faction, commander, and terrain definitions', () => {
  it('contains all validated factions, commanders, and terrains', () => {
    expect(FACTION_DEFINITIONS).toHaveLength(5);
    expect(COMMANDER_DEFINITIONS).toHaveLength(17);
    expect(TERRAIN_DEFINITIONS).toHaveLength(5);
    expect(FactionDefinitionsSchema.parse(FACTION_DEFINITIONS)).toEqual(
      FACTION_DEFINITIONS,
    );
    expect(CommanderDefinitionsSchema.parse(COMMANDER_DEFINITIONS)).toEqual(
      COMMANDER_DEFINITIONS,
    );
    expect(TerrainDefinitionsSchema.parse(TERRAIN_DEFINITIONS)).toEqual(
      TERRAIN_DEFINITIONS,
    );
  });

  it('rejects duplicate faction ids and malformed terrain definitions', () => {
    const duplicateFactions = FACTION_DEFINITIONS.map((faction) => ({
      ...faction,
    }));
    duplicateFactions[1] = {
      ...duplicateFactions[1],
      id: duplicateFactions[0].id,
    };

    expect(FactionDefinitionsSchema.safeParse(duplicateFactions).success).toBe(
      false,
    );
    expect(
      TerrainDefinitionsSchema.safeParse(
        TERRAIN_DEFINITIONS.map((terrain, index) =>
          index === 0 ? { ...terrain, name: '' } : terrain,
        ),
      ).success,
    ).toBe(false);
  });
});
