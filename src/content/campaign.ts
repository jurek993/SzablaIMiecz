import { z } from 'zod';

export const CampaignFactionIdSchema = z.enum([
  'poland',
  'france',
  'spain',
  'ottoman',
  'barbarian',
]);
const CampaignTerrainIdSchema = z.enum([
  'plain',
  'fortress',
  'port',
  'river',
  'forest',
]);

/** Ukształtowanie terenu prowincji — wpływa na czas przejścia armii. */
export const CampaignReliefSchema = z.enum([
  'plain',
  'hills',
  'forest',
  'mountains',
]);
export type CampaignRelief = z.infer<typeof CampaignReliefSchema>;

export const CampaignProvinceSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    x: z.number().int().nonnegative(),
    y: z.number().int().nonnegative(),
    initialOwner: CampaignFactionIdSchema,
    terrain: CampaignTerrainIdSchema,
    relief: CampaignReliefSchema,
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
    { id: 'wars', name: 'Warszawa', x: 572, y: 324, initialOwner: 'poland', terrain: 'river', relief: 'plain' },
    { id: 'krak', name: 'Kraków', x: 554, y: 366, initialOwner: 'poland', terrain: 'fortress', relief: 'hills' },
    { id: 'gdan', name: 'Gdańsk', x: 542, y: 294, initialOwner: 'poland', terrain: 'port', relief: 'forest' },
    { id: 'wiln', name: 'Wilno', x: 624, y: 276, initialOwner: 'poland', terrain: 'forest', relief: 'forest' },
    { id: 'lwow', name: 'Lwów', x: 622, y: 368, initialOwner: 'poland', terrain: 'fortress', relief: 'mountains' },
    { id: 'pary', name: 'Paryż', x: 352, y: 376, initialOwner: 'france', terrain: 'river', relief: 'plain' },
    { id: 'lyon', name: 'Lyon', x: 386, y: 424, initialOwner: 'france', terrain: 'river', relief: 'mountains' },
    { id: 'bord', name: 'Bordeaux', x: 316, y: 434, initialOwner: 'france', terrain: 'port', relief: 'plain' },
    { id: 'mars', name: 'Marsylia', x: 388, y: 464, initialOwner: 'france', terrain: 'port', relief: 'plain' },
    { id: 'stra', name: 'Strasburg', x: 416, y: 384, initialOwner: 'france', terrain: 'fortress', relief: 'hills' },
    { id: 'madr', name: 'Madryt', x: 242, y: 505, initialOwner: 'spain', terrain: 'fortress', relief: 'mountains' },
    { id: 'sewi', name: 'Sewilla', x: 216, y: 550, initialOwner: 'spain', terrain: 'river', relief: 'plain' },
    { id: 'barc', name: 'Barcelona', x: 292, y: 488, initialOwner: 'spain', terrain: 'port', relief: 'mountains' },
    { id: 'neap', name: 'Neapol', x: 526, y: 524, initialOwner: 'spain', terrain: 'port', relief: 'mountains' },
    { id: 'medi', name: 'Mediolan', x: 432, y: 422, initialOwner: 'spain', terrain: 'fortress', relief: 'mountains' },
    { id: 'stam', name: 'Stambuł', x: 706, y: 498, initialOwner: 'ottoman', terrain: 'port', relief: 'plain' },
    { id: 'belg', name: 'Belgrad', x: 594, y: 456, initialOwner: 'ottoman', terrain: 'fortress', relief: 'hills' },
    { id: 'buda', name: 'Budapeszt', x: 566, y: 412, initialOwner: 'ottoman', terrain: 'river', relief: 'plain' },
    { id: 'aten', name: 'Ateny', x: 644, y: 550, initialOwner: 'ottoman', terrain: 'port', relief: 'mountains' },
    { id: 'anka', name: 'Ankara', x: 774, y: 514, initialOwner: 'ottoman', terrain: 'plain', relief: 'mountains' },
    { id: 'wied', name: 'Wiedeń', x: 524, y: 392, initialOwner: 'barbarian', terrain: 'fortress', relief: 'hills' },
    { id: 'prag', name: 'Praga', x: 494, y: 360, initialOwner: 'barbarian', terrain: 'forest', relief: 'hills' },
    { id: 'berl', name: 'Berlin', x: 484, y: 314, initialOwner: 'barbarian', terrain: 'plain', relief: 'forest' },
    { id: 'lond', name: 'Londyn', x: 334, y: 328, initialOwner: 'barbarian', terrain: 'port', relief: 'plain' },
    { id: 'amst', name: 'Amsterdam', x: 404, y: 318, initialOwner: 'barbarian', terrain: 'port', relief: 'plain' },
    { id: 'brux', name: 'Bruksela', x: 382, y: 344, initialOwner: 'barbarian', terrain: 'plain', relief: 'plain' },
    { id: 'stoc', name: 'Sztokholm', x: 526, y: 206, initialOwner: 'barbarian', terrain: 'forest', relief: 'forest' },
    { id: 'mosk', name: 'Moskwa', x: 766, y: 232, initialOwner: 'barbarian', terrain: 'forest', relief: 'forest' },
    { id: 'kijo', name: 'Kijów', x: 688, y: 344, initialOwner: 'barbarian', terrain: 'river', relief: 'forest' },
    { id: 'wene', name: 'Wenecja', x: 498, y: 454, initialOwner: 'barbarian', terrain: 'port', relief: 'plain' },
    { id: 'rzym', name: 'Rzym', x: 496, y: 498, initialOwner: 'barbarian', terrain: 'fortress', relief: 'plain' },
    { id: 'lizb', name: 'Lizbona', x: 184, y: 520, initialOwner: 'barbarian', terrain: 'port', relief: 'hills' },
    { id: 'kope', name: 'Kopenhaga', x: 472, y: 274, initialOwner: 'barbarian', terrain: 'port', relief: 'plain' },
    { id: 'buka', name: 'Bukareszt', x: 658, y: 458, initialOwner: 'barbarian', terrain: 'plain', relief: 'plain' },
    { id: 'edyn', name: 'Edynburg', x: 316, y: 250, initialOwner: 'barbarian', terrain: 'forest', relief: 'hills' },
  ]);

export const CampaignEdgesSchema = z
  .array(z.tuple([z.string().min(1), z.string().min(1)]))
  .superRefine((edges, context) => {
    const provinceIds = new Set(CAMPAIGN_PROVINCES.map(({ id }) => id));
    const seen = new Set<string>();
    edges.forEach(([left, right], index) => {
      if (!provinceIds.has(left) || !provinceIds.has(right) || left === right) {
        context.addIssue({
          code: 'custom',
          path: [index],
          message: `Invalid campaign edge: ${left}/${right}`,
        });
      }
      const key = [left, right].sort().join(':');
      if (seen.has(key)) {
        context.addIssue({
          code: 'custom',
          path: [index],
          message: `Duplicate campaign edge: ${left}/${right}`,
        });
      }
      seen.add(key);
    });
  });

export const CAMPAIGN_EDGES = CampaignEdgesSchema.parse([
  ['lizb', 'sewi'], ['lizb', 'madr'], ['sewi', 'madr'], ['sewi', 'barc'], ['madr', 'barc'], ['madr', 'bord'], ['barc', 'bord'], ['barc', 'mars'],
  ['bord', 'pary'], ['bord', 'lyon'], ['bord', 'mars'], ['pary', 'lyon'], ['pary', 'stra'], ['pary', 'brux'], ['pary', 'lond'],
  ['lyon', 'mars'], ['lyon', 'stra'], ['lyon', 'medi'], ['mars', 'medi'],
  ['brux', 'amst'], ['brux', 'stra'], ['brux', 'lond'], ['amst', 'berl'], ['amst', 'lond'], ['amst', 'kope'],
  ['stra', 'berl'], ['stra', 'prag'], ['stra', 'medi'],
  ['lond', 'edyn'], ['edyn', 'stoc'], ['kope', 'stoc'], ['kope', 'berl'], ['kope', 'gdan'], ['stoc', 'gdan'], ['stoc', 'wiln'],
  ['berl', 'prag'], ['berl', 'gdan'], ['berl', 'wars'],
  ['prag', 'wied'], ['prag', 'krak'], ['prag', 'wars'],
  ['wied', 'medi'], ['wied', 'wene'], ['wied', 'buda'], ['wied', 'krak'],
  ['medi', 'wene'], ['medi', 'rzym'], ['wene', 'rzym'], ['wene', 'buda'], ['wene', 'belg'], ['rzym', 'neap'], ['neap', 'aten'], ['barc', 'neap'],
  ['gdan', 'wars'], ['gdan', 'wiln'], ['wars', 'krak'], ['wars', 'wiln'], ['wars', 'lwow'],
  ['krak', 'buda'], ['krak', 'lwow'], ['wiln', 'mosk'], ['wiln', 'kijo'], ['wiln', 'lwow'],
  ['lwow', 'kijo'], ['lwow', 'buda'], ['lwow', 'buka'], ['kijo', 'mosk'], ['kijo', 'buka'],
  ['buda', 'belg'], ['buda', 'buka'], ['belg', 'buka'], ['belg', 'aten'], ['belg', 'stam'],
  ['buka', 'stam'], ['aten', 'stam'], ['stam', 'anka'], ['aten', 'anka'],
]);
