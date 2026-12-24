import { z } from 'zod';
import { FACTION_DATA } from './factions.data';

export const CommanderDefinitionSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    desc: z.string().min(1),
    art: z.string().min(1).optional(),
  })
  .strict();

export type CommanderDefinition = z.infer<typeof CommanderDefinitionSchema>;

const NativeAbilitySchema = z
  .object({
    name: z.string().min(1),
    icon: z.string().min(1),
    shortTag: z.string().min(1),
    desc: z.string().min(1),
  })
  .strict();

export const FactionDefinitionSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    fullName: z.string().min(1),
    emblem: z.string().min(1),
    heroArt: z.string().min(1),
    playable: z.boolean().optional(),
    perk: z.string().min(1),
    nativeAbility: NativeAbilitySchema,
    drumDesc: z.string().min(1),
    leaders: z.array(CommanderDefinitionSchema).min(1),
  })
  .strict();

export type FactionDefinition = z.infer<typeof FactionDefinitionSchema>;

export const FactionDefinitionsSchema = z
  .array(FactionDefinitionSchema)
  .length(5)
  .superRefine((factions, context) => {
    const seenIds = new Set<string>();

    factions.forEach((faction, index) => {
      if (seenIds.has(faction.id)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'id'],
          message: `Duplicate faction id: ${faction.id}`,
        });
      }

      seenIds.add(faction.id);
    });
  });

export const CommanderDefinitionsSchema = z
  .array(CommanderDefinitionSchema)
  .length(17)
  .superRefine((commanders, context) => {
    const seenIds = new Set<string>();

    commanders.forEach((commander, index) => {
      if (seenIds.has(commander.id)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'id'],
          message: `Duplicate commander id: ${commander.id}`,
        });
      }

      seenIds.add(commander.id);
    });
  });

export const FACTION_DEFINITIONS: FactionDefinition[] =
  FactionDefinitionsSchema.parse(Object.values(FACTION_DATA));

export const COMMANDER_DEFINITIONS: CommanderDefinition[] =
  CommanderDefinitionsSchema.parse(
    FACTION_DEFINITIONS.flatMap((faction) => faction.leaders),
  );
