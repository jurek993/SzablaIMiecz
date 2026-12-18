import { z } from 'zod';
import { TERRAIN_DATA } from './terrains.data';

export const TerrainDefinitionSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    icon: z.string().min(1),
    desc: z.string().min(1),
    histNote: z.string().min(1),
  })
  .strict();

export type TerrainDefinition = z.infer<typeof TerrainDefinitionSchema>;

export const TerrainDefinitionsSchema = z
  .array(TerrainDefinitionSchema)
  .length(5)
  .superRefine((terrains, context) => {
    const seenIds = new Set<string>();

    terrains.forEach((terrain, index) => {
      if (seenIds.has(terrain.id)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'id'],
          message: `Duplicate terrain id: ${terrain.id}`,
        });
      }

      seenIds.add(terrain.id);
    });
  });

export const TERRAIN_DEFINITIONS: TerrainDefinition[] =
  TerrainDefinitionsSchema.parse(Object.values(TERRAIN_DATA));
