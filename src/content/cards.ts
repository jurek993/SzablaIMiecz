import { z } from 'zod';
import { CARD_DATA } from './cards.data';

export const CardDefinitionSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    str: z.number().int(),
    row: z.string().min(1),
    ability: z.string(),
    faction: z.string().min(1),
    source: z.enum(['faction', 'special', 'historical', 'campaign']),
    armTag: z.string().optional(),
    artillery: z.boolean().optional(),
    charges: z.number().int().positive().optional(),
    shotCost: z.number().int().positive().optional(),
    shotDamage: z.number().int().positive().optional(),
    bondKey: z.string().optional(),
    canReserve: z.boolean().optional(),
    desc: z.string().optional(),
    effectIcon: z.string().optional(),
    factionKey: z.string().optional(),
    factionSpecial: z.boolean().optional(),
    flavor: z.string().optional(),
    givesPowder: z.boolean().optional(),
    hero: z.boolean().optional(),
    immovable: z.boolean().optional(),
    logistics: z.boolean().optional(),
    explosionDamage: z.number().int().positive().optional(),
    fortification: z.boolean().optional(),
    mercenary: z.boolean().optional(),
    hiddenOrder: z.boolean().optional(),
    hiddenOrderCounter: z.boolean().optional(),
    defense: z.number().int().positive().optional(),
    powderOnPlay: z.number().int().positive().optional(),
    fireOnPlay: z.number().int().nonnegative().optional(),
    lore: z.string().optional(),
    minWeatherStr: z.number().finite().optional(),
    poolGroup: z.string().optional(),
    special: z.boolean().optional(),
    subTags: z.array(z.string()).optional(),
    traitor: z.boolean().optional(),
    unique: z.boolean().optional(),
  })
  .strict();

export type CardDefinition = z.infer<typeof CardDefinitionSchema>;

export const CardDefinitionsSchema = z
  .array(CardDefinitionSchema)
  .superRefine((cards, context) => {
    const seenIds = new Set<string>();

    cards.forEach((card, index) => {
      if (seenIds.has(card.id)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'id'],
          message: `Duplicate card id: ${card.id}`,
        });
      }

      seenIds.add(card.id);
    });
  });

export const CARD_DEFINITIONS: CardDefinition[] =
  CardDefinitionsSchema.parse(CARD_DATA);
