import { z } from 'zod';

export const CampaignFactionIdSchema = z.enum([
  'poland',
  'france',
  'spain',
  'ottoman',
  'barbarian',
]);

export const CampaignProvinceSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    x: z.number().int().nonnegative(),
    y: z.number().int().nonnegative(),
    initialOwner: CampaignFactionIdSchema,
  })
  .strict();

export const CampaignProvincesSchema = z
  .array(CampaignProvinceSchema)
  .length(35)
  .superRefine((provinces, context) => {
    const seenIds = new Set<string>();
    provinces.forEach((province, index) => {
      if (seenIds.has(province.id)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'id'],
          message: `Duplicate campaign province id: ${province.id}`,
        });
      }
      seenIds.add(province.id);
    });
  });

export type CampaignProvince = z.infer<typeof CampaignProvinceSchema>;
export type CampaignProvinceFactionId = z.infer<
  typeof CampaignFactionIdSchema
>;

export const CAMPAIGN_PROVINCES: CampaignProvince[] =
  CampaignProvincesSchema.parse([
    { id: 'wars', name: 'Warszawa', x: 572, y: 324, initialOwner: 'poland' },
    { id: 'krak', name: 'Kraków', x: 554, y: 366, initialOwner: 'poland' },
    { id: 'gdan', name: 'Gdańsk', x: 542, y: 294, initialOwner: 'poland' },
    { id: 'wiln', name: 'Wilno', x: 624, y: 276, initialOwner: 'poland' },
    { id: 'lwow', name: 'Lwów', x: 622, y: 368, initialOwner: 'poland' },
    { id: 'pary', name: 'Paryż', x: 352, y: 376, initialOwner: 'france' },
    { id: 'lyon', name: 'Lyon', x: 386, y: 424, initialOwner: 'france' },
    { id: 'bord', name: 'Bordeaux', x: 316, y: 434, initialOwner: 'france' },
    { id: 'mars', name: 'Marsylia', x: 388, y: 464, initialOwner: 'france' },
    { id: 'stra', name: 'Strasburg', x: 416, y: 384, initialOwner: 'france' },
    { id: 'madr', name: 'Madryt', x: 242, y: 505, initialOwner: 'spain' },
    { id: 'sewi', name: 'Sewilla', x: 216, y: 550, initialOwner: 'spain' },
    { id: 'barc', name: 'Barcelona', x: 292, y: 488, initialOwner: 'spain' },
    { id: 'neap', name: 'Neapol', x: 526, y: 524, initialOwner: 'spain' },
    { id: 'medi', name: 'Mediolan', x: 446, y: 436, initialOwner: 'spain' },
    { id: 'stam', name: 'Stambuł', x: 706, y: 498, initialOwner: 'ottoman' },
    { id: 'belg', name: 'Belgrad', x: 594, y: 456, initialOwner: 'ottoman' },
    { id: 'buda', name: 'Budapeszt', x: 566, y: 412, initialOwner: 'ottoman' },
    { id: 'aten', name: 'Ateny', x: 644, y: 550, initialOwner: 'ottoman' },
    { id: 'anka', name: 'Ankara', x: 774, y: 514, initialOwner: 'ottoman' },
    { id: 'wied', name: 'Wiedeń', x: 524, y: 392, initialOwner: 'barbarian' },
    { id: 'prag', name: 'Praga', x: 494, y: 360, initialOwner: 'barbarian' },
    { id: 'berl', name: 'Berlin', x: 484, y: 314, initialOwner: 'barbarian' },
    { id: 'lond', name: 'Londyn', x: 334, y: 328, initialOwner: 'barbarian' },
    { id: 'amst', name: 'Amsterdam', x: 404, y: 318, initialOwner: 'barbarian' },
    { id: 'brux', name: 'Bruksela', x: 382, y: 344, initialOwner: 'barbarian' },
    { id: 'stoc', name: 'Sztokholm', x: 526, y: 206, initialOwner: 'barbarian' },
    { id: 'mosk', name: 'Moskwa', x: 766, y: 232, initialOwner: 'barbarian' },
    { id: 'kijo', name: 'Kijów', x: 688, y: 344, initialOwner: 'barbarian' },
    { id: 'wene', name: 'Wenecja', x: 482, y: 444, initialOwner: 'barbarian' },
    { id: 'rzym', name: 'Rzym', x: 496, y: 498, initialOwner: 'barbarian' },
    { id: 'lizb', name: 'Lizbona', x: 184, y: 520, initialOwner: 'barbarian' },
    { id: 'kope', name: 'Kopenhaga', x: 472, y: 274, initialOwner: 'barbarian' },
    { id: 'buka', name: 'Bukareszt', x: 658, y: 458, initialOwner: 'barbarian' },
    { id: 'edyn', name: 'Edynburg', x: 316, y: 250, initialOwner: 'barbarian' },
  ]);
