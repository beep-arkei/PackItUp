import * as THREE from 'three';

export type EntityRigCategory =
  | 'humanoid'
  | 'passive'
  | 'hostile'
  | 'aquatic'
  | 'boss'
  | 'block_entity';

export const ENTITY_RIG_CATEGORIES: { id: EntityRigCategory; label: string }[] = [
  { id: 'humanoid', label: 'Humanoid & Players' },
  { id: 'passive', label: 'Passive & Farm Mobs' },
  { id: 'hostile', label: 'Hostile & Neutral Mobs' },
  { id: 'aquatic', label: 'Aquatic Mobs' },
  { id: 'boss', label: 'Bosses' },
  { id: 'block_entity', label: 'Block Entities & Vehicles' },
];

export type EntityRigId =
  // Humanoid & Players (9)
  | 'humanoid_64'
  | 'humanoid_slim'
  | 'humanoid_32'
  | 'zombie'
  | 'skeleton'
  | 'piglin'
  | 'villager'
  | 'illager'
  | 'armor_stand'
  // Passive & Farm Mobs (25)
  | 'cow_64'
  | 'cow_32'
  | 'pig'
  | 'sheep'
  | 'chicken'
  | 'horse'
  | 'rabbit'
  | 'cat'
  | 'wolf'
  | 'fox'
  | 'panda'
  | 'polar_bear'
  | 'goat'
  | 'frog'
  | 'camel'
  | 'sniffer'
  | 'armadillo'
  | 'strider'
  | 'turtle'
  | 'bee'
  | 'parrot'
  | 'bat'
  | 'allay'
  | 'llama'
  | 'ghast'
  // Hostile & Neutral Mobs (16)
  | 'creeper'
  | 'spider'
  | 'enderman'
  | 'slime'
  | 'blaze'
  | 'breeze'
  | 'phantom'
  | 'silverfish'
  | 'shulker'
  | 'guardian'
  | 'ravager'
  | 'creaking'
  | 'warden'
  | 'iron_golem'
  | 'snow_golem'
  | 'hoglin'
  // Aquatic Mobs (8)
  | 'squid'
  | 'axolotl'
  | 'dolphin'
  | 'cod'
  | 'salmon'
  | 'pufferfish'
  | 'tropical_fish'
  | 'tadpole'
  // Bosses (2)
  | 'ender_dragon'
  | 'wither'
  // Block Entities & Vehicles (15)
  | 'chest'
  | 'double_chest'
  | 'ender_chest'
  | 'bed'
  | 'boat'
  | 'minecart'
  | 'sign'
  | 'banner'
  | 'bell'
  | 'conduit'
  | 'decorated_pot'
  | 'shield'
  | 'trident'
  | 'elytra'
  | 'generic_box';

/**
 * Box definition expressed directly in Minecraft Java `ModelPart` coordinates:
 * - X increases toward mob's left
 * - Y increases DOWNWARD (24 = ground)
 * - Z increases BACKWARD (-Z = front/face)
 */
interface JavaBoxDef {
  origin: [number, number, number];
  size: [number, number, number];
  uv: [number, number];
  inflate?: number;
  mirror?: boolean;
}

interface JavaPartDef {
  name: string;
  pivot: [number, number, number];
  rot?: [number, number, number];
  boxes: JavaBoxDef[];
  translucent?: boolean;
}

export interface EntityRigDefinition {
  id: EntityRigId;
  label: string;
  category: EntityRigCategory;
  texWidth: number;
  texHeight: number;
  parts: JavaPartDef[];
}

function makeHumanoidParts(opts: { slim?: boolean; legacy32?: boolean; hat?: boolean } = {}): JavaPartDef[] {
  const armW = opts.slim ? 3 : 4;
  const rArmOriginX = opts.slim ? -2 : -3;
  const hatBoxes: JavaBoxDef[] = opts.hat
    ? [{ origin: [-4, -8, -4], size: [8, 8, 8], uv: [32, 0], inflate: 0.5 }]
    : [];

  return [
    {
      name: 'head',
      pivot: [0, 0, 0],
      boxes: [{ origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] }, ...hatBoxes],
    },
    { name: 'body', pivot: [0, 0, 0], boxes: [{ origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16] }] },
    { name: 'right_arm', pivot: [-5, 2, 0], boxes: [{ origin: [rArmOriginX, -2, -2], size: [armW, 12, 4], uv: [40, 16] }] },
    {
      name: 'left_arm',
      pivot: [5, 2, 0],
      boxes: [
        opts.legacy32
          ? { origin: [-1, -2, -2], size: [armW, 12, 4], uv: [40, 16], mirror: true }
          : { origin: [-1, -2, -2], size: [armW, 12, 4], uv: [32, 48] },
      ],
    },
    { name: 'right_leg', pivot: [-1.9, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
    {
      name: 'left_leg',
      pivot: [1.9, 12, 0],
      boxes: [
        opts.legacy32
          ? { origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], mirror: true }
          : { origin: [-2, 0, -2], size: [4, 12, 4], uv: [16, 48] },
      ],
    },
  ];
}

export const ENTITY_RIGS: EntityRigDefinition[] = [
  // ================= HUMANOID & PLAYERS (9) =================
  {
    id: 'humanoid_64',
    label: 'Player / Steve (64×64 Classic)',
    category: 'humanoid',
    texWidth: 64,
    texHeight: 64,
    parts: makeHumanoidParts({ hat: true }),
  },
  {
    id: 'humanoid_slim',
    label: 'Player / Alex (64×64 Slim)',
    category: 'humanoid',
    texWidth: 64,
    texHeight: 64,
    parts: makeHumanoidParts({ slim: true, hat: true }),
  },
  {
    id: 'humanoid_32',
    label: 'Humanoid Legacy (64×32)',
    category: 'humanoid',
    texWidth: 64,
    texHeight: 32,
    parts: makeHumanoidParts({ legacy32: true }),
  },
  {
    id: 'zombie',
    label: 'Zombie / Husk / Drowned',
    category: 'humanoid',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 0, 0],
        boxes: [
          { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] },
          { origin: [-4, -8, -4], size: [8, 8, 8], uv: [32, 0], inflate: 0.45 },
        ],
      },
      { name: 'body', pivot: [0, 0, 0], boxes: [{ origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16] }] },
      { name: 'right_arm', pivot: [-5, 2, 0], rot: [-Math.PI / 2, 0, 0], boxes: [{ origin: [-3, -2, -2], size: [4, 12, 4], uv: [40, 16] }] },
      { name: 'left_arm', pivot: [5, 2, 0], rot: [-Math.PI / 2, 0, 0], boxes: [{ origin: [-1, -2, -2], size: [4, 12, 4], uv: [40, 16], mirror: true }] },
      { name: 'right_leg', pivot: [-1.9, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_leg', pivot: [1.9, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], mirror: true }] },
    ],
  },
  {
    id: 'skeleton',
    label: 'Skeleton / Stray / Bogged / Wither',
    category: 'humanoid',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'head', pivot: [0, 0, 0], boxes: [{ origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] }] },
      { name: 'body', pivot: [0, 0, 0], boxes: [{ origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16] }] },
      { name: 'right_arm', pivot: [-5, 2, 0], boxes: [{ origin: [-1, -2, -1], size: [2, 12, 2], uv: [40, 16] }] },
      { name: 'left_arm', pivot: [5, 2, 0], boxes: [{ origin: [-1, -2, -1], size: [2, 12, 2], uv: [40, 16], mirror: true }] },
      { name: 'right_leg', pivot: [-2, 12, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 12, 2], uv: [0, 16] }] },
      { name: 'left_leg', pivot: [2, 12, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 12, 2], uv: [0, 16], mirror: true }] },
    ],
  },
  {
    id: 'piglin',
    label: 'Piglin / Zombified / Brute',
    category: 'humanoid',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 0, 0],
        boxes: [
          { origin: [-5, -8, -4], size: [10, 8, 8], uv: [0, 0] },
          { origin: [-2, -4, -5], size: [4, 4, 1], uv: [31, 1] },
          { origin: [2, -2, -5], size: [1, 2, 1], uv: [2, 4] },
          { origin: [-3, -2, -5], size: [1, 2, 1], uv: [2, 0] },
        ],
      },
      { name: 'left_ear', pivot: [4.5, -6, 0], rot: [0, 0, -0.52], boxes: [{ origin: [0, 0, -2], size: [1, 5, 4], uv: [51, 6] }] },
      { name: 'right_ear', pivot: [-4.5, -6, 0], rot: [0, 0, 0.52], boxes: [{ origin: [-1, 0, -2], size: [1, 5, 4], uv: [39, 6] }] },
      { name: 'body', pivot: [0, 0, 0], boxes: [{ origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16] }] },
      { name: 'right_arm', pivot: [-5, 2, 0], boxes: [{ origin: [-3, -2, -2], size: [4, 12, 4], uv: [40, 16] }] },
      { name: 'left_arm', pivot: [5, 2, 0], boxes: [{ origin: [-1, -2, -2], size: [4, 12, 4], uv: [32, 48] }] },
      { name: 'right_leg', pivot: [-1.9, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_leg', pivot: [1.9, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [16, 48] }] },
    ],
  },
  {
    id: 'villager',
    label: 'Villager / Zombie Villager',
    category: 'humanoid',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 0, 0],
        boxes: [
          { origin: [-4, -10, -4], size: [8, 10, 8], uv: [0, 0] },
          { origin: [-1, -3, -6], size: [2, 4, 2], uv: [24, 0] },
        ],
      },
      {
        name: 'body',
        pivot: [0, 0, 0],
        boxes: [
          { origin: [-4, 0, -3], size: [8, 12, 6], uv: [16, 20] },
          { origin: [-4, 0, -3], size: [8, 18, 6], uv: [0, 38], inflate: 0.5 },
        ],
      },
      {
        name: 'arms',
        pivot: [0, 3, -1],
        rot: [-0.75, 0, 0],
        boxes: [
          { origin: [-4, 2, -2], size: [8, 4, 4], uv: [40, 38] },
          { origin: [-8, -2, -2], size: [4, 8, 4], uv: [44, 22] },
          { origin: [4, -2, -2], size: [4, 8, 4], uv: [44, 22], mirror: true },
        ],
      },
      { name: 'right_leg', pivot: [-2, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 22] }] },
      { name: 'left_leg', pivot: [2, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 22], mirror: true }] },
    ],
  },
  {
    id: 'illager',
    label: 'Illager (Pillager / Vindicator / Evoker)',
    category: 'humanoid',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 0, 0],
        boxes: [
          { origin: [-4, -10, -4], size: [8, 10, 8], uv: [0, 0] },
          { origin: [-1, -3, -6], size: [2, 4, 2], uv: [24, 0] },
        ],
      },
      {
        name: 'body',
        pivot: [0, 0, 0],
        boxes: [
          { origin: [-4, 0, -3], size: [8, 12, 6], uv: [16, 20] },
          { origin: [-4, 0, -3], size: [8, 18, 6], uv: [0, 38], inflate: 0.5 },
        ],
      },
      { name: 'right_arm', pivot: [-5, 2, 0], boxes: [{ origin: [-3, -2, -2], size: [4, 12, 4], uv: [40, 46] }] },
      { name: 'left_arm', pivot: [5, 2, 0], boxes: [{ origin: [-1, -2, -2], size: [4, 12, 4], uv: [40, 46], mirror: true }] },
      { name: 'right_leg', pivot: [-2, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 22] }] },
      { name: 'left_leg', pivot: [2, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 22], mirror: true }] },
    ],
  },
  {
    id: 'armor_stand',
    label: 'Armor Stand',
    category: 'humanoid',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'head', pivot: [0, 1, 0], boxes: [{ origin: [-1, -7, -1], size: [2, 7, 2], uv: [0, 0] }] },
      { name: 'body', pivot: [0, 0, 0], boxes: [{ origin: [-6, 0, -1.5], size: [12, 3, 3], uv: [0, 26] }] },
      { name: 'right_body_stick', pivot: [0, 0, 0], boxes: [{ origin: [-3, 3, -1], size: [2, 7, 2], uv: [16, 0] }] },
      { name: 'left_body_stick', pivot: [0, 0, 0], boxes: [{ origin: [1, 3, -1], size: [2, 7, 2], uv: [48, 16] }] },
      { name: 'shoulder_stick', pivot: [0, 0, 0], boxes: [{ origin: [-4, 10, -1], size: [8, 2, 2], uv: [0, 48] }] },
      { name: 'right_arm', pivot: [-5, 2, 0], boxes: [{ origin: [-2, -2, -1], size: [2, 12, 2], uv: [24, 0] }] },
      { name: 'left_arm', pivot: [5, 2, 0], boxes: [{ origin: [0, -2, -1], size: [2, 12, 2], uv: [32, 16] }] },
      { name: 'right_leg', pivot: [-1.9, 12, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 11, 2], uv: [8, 0] }] },
      { name: 'left_leg', pivot: [1.9, 12, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 11, 2], uv: [40, 16] }] },
      { name: 'base_plate', pivot: [0, 24, 0], boxes: [{ origin: [-6, -1, -6], size: [12, 1, 12], uv: [0, 32] }] },
    ],
  },

  // ================= PASSIVE & FARM MOBS (25) =================
  {
    id: 'cow_64',
    label: 'Cow (64×64 Modern)',
    category: 'passive',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 4, -8],
        boxes: [
          { origin: [-4, -4, -6], size: [8, 8, 6], uv: [0, 0] },
          { origin: [-5, -5, -5], size: [1, 3, 1], uv: [22, 0] },
          { origin: [4, -5, -5], size: [1, 3, 1], uv: [22, 0] },
          { origin: [-3, 1, -7], size: [6, 3, 1], uv: [1, 33] },
        ],
      },
      {
        name: 'body',
        pivot: [0, 5, 2],
        rot: [Math.PI / 2, 0, 0],
        boxes: [
          { origin: [-6, -10, -7], size: [12, 18, 10], uv: [18, 4] },
          { origin: [-2, 2, -8], size: [4, 6, 1], uv: [52, 0] },
        ],
      },
      { name: 'right_hind_leg', pivot: [-4, 12, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_hind_leg', pivot: [4, 12, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], mirror: true }] },
      { name: 'right_front_leg', pivot: [-4, 12, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_front_leg', pivot: [4, 12, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], mirror: true }] },
    ],
  },
  {
    id: 'cow_32',
    label: 'Cow (64×32 Legacy)',
    category: 'passive',
    texWidth: 64,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [0, 4, -8],
        boxes: [
          { origin: [-4, -4, -6], size: [8, 8, 6], uv: [0, 0] },
          { origin: [-5, -5, -4], size: [1, 3, 1], uv: [22, 0] },
          { origin: [4, -5, -4], size: [1, 3, 1], uv: [22, 0] },
        ],
      },
      {
        name: 'body',
        pivot: [0, 5, 2],
        rot: [Math.PI / 2, 0, 0],
        boxes: [
          { origin: [-6, -10, -7], size: [12, 18, 10], uv: [18, 4] },
          { origin: [-2, 2, -8], size: [4, 6, 1], uv: [52, 0] },
        ],
      },
      { name: 'right_hind_leg', pivot: [-4, 12, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_hind_leg', pivot: [4, 12, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], mirror: true }] },
      { name: 'right_front_leg', pivot: [-4, 12, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_front_leg', pivot: [4, 12, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], mirror: true }] },
    ],
  },
  {
    id: 'pig',
    label: 'Pig',
    category: 'passive',
    texWidth: 64,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [0, 12, -6],
        boxes: [
          { origin: [-4, -4, -8], size: [8, 8, 8], uv: [0, 0] },
          { origin: [-2, 0, -9], size: [4, 3, 1], uv: [16, 16] },
        ],
      },
      {
        name: 'body',
        pivot: [0, 11, 2],
        rot: [Math.PI / 2, 0, 0],
        boxes: [{ origin: [-5, -10, -7], size: [10, 16, 8], uv: [28, 8] }],
      },
      { name: 'right_hind_leg', pivot: [-3, 18, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 6, 4], uv: [0, 16] }] },
      { name: 'left_hind_leg', pivot: [3, 18, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 6, 4], uv: [0, 16] }] },
      { name: 'right_front_leg', pivot: [-3, 18, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 6, 4], uv: [0, 16] }] },
      { name: 'left_front_leg', pivot: [3, 18, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 6, 4], uv: [0, 16] }] },
    ],
  },
  {
    id: 'sheep',
    label: 'Sheep (Body + Wool Fur)',
    category: 'passive',
    texWidth: 64,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [0, 6, -8],
        boxes: [{ origin: [-3, -4, -6], size: [6, 6, 8], uv: [0, 0] }],
      },
      {
        name: 'body',
        pivot: [0, 5, 2],
        rot: [Math.PI / 2, 0, 0],
        boxes: [{ origin: [-4, -10, -7], size: [8, 16, 6], uv: [28, 8] }],
      },
      {
        name: 'wool_fur',
        pivot: [0, 5, 2],
        rot: [Math.PI / 2, 0, 0],
        translucent: true,
        boxes: [{ origin: [-4, -10, -7], size: [8, 16, 6], uv: [28, 8], inflate: 1.5 }],
      },
      { name: 'right_hind_leg', pivot: [-3, 12, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_hind_leg', pivot: [3, 12, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'right_front_leg', pivot: [-3, 12, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_front_leg', pivot: [3, 12, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
    ],
  },
  {
    id: 'chicken',
    label: 'Chicken',
    category: 'passive',
    texWidth: 64,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [0, 15, -4],
        boxes: [
          { origin: [-2, -6, -2], size: [4, 6, 3], uv: [0, 0] },
          { origin: [-2, -4, -4], size: [4, 2, 2], uv: [14, 0] },
          { origin: [-1, -2, -3], size: [2, 2, 2], uv: [14, 4] },
        ],
      },
      {
        name: 'body',
        pivot: [0, 16, 0],
        rot: [Math.PI / 2, 0, 0],
        boxes: [{ origin: [-3, -4, -3], size: [6, 8, 6], uv: [0, 9] }],
      },
      { name: 'right_wing', pivot: [-4, 13, 0], boxes: [{ origin: [0, 0, -3], size: [1, 4, 6], uv: [24, 13] }] },
      { name: 'left_wing', pivot: [4, 13, 0], boxes: [{ origin: [-1, 0, -3], size: [1, 4, 6], uv: [24, 13] }] },
      { name: 'right_leg', pivot: [-2, 19, 1], boxes: [{ origin: [-1, 0, -3], size: [3, 5, 3], uv: [26, 0] }] },
      { name: 'left_leg', pivot: [1, 19, 1], boxes: [{ origin: [-1, 0, -3], size: [3, 5, 3], uv: [26, 0] }] },
    ],
  },
  {
    id: 'horse',
    label: 'Horse / Donkey / Mule',
    category: 'passive',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head_neck',
        pivot: [0, 4, -8],
        rot: [0.52, 0, 0],
        boxes: [
          { origin: [-2.05, -6, -2], size: [4, 12, 7], uv: [0, 35] },
          { origin: [-3, -11, -2], size: [6, 5, 7], uv: [0, 13] },
          { origin: [-2, -11, -7], size: [4, 5, 5], uv: [0, 25] },
          { origin: [-1, -11, 5.01], size: [2, 16, 2], uv: [56, 36] },
          { origin: [0.55, -13, 3.99], size: [2, 3, 1], uv: [19, 16] },
          { origin: [-2.55, -13, 3.99], size: [2, 3, 1], uv: [19, 16] },
        ],
      },
      { name: 'body', pivot: [0, 11, 5], boxes: [{ origin: [-5, -8, -17], size: [10, 10, 22], uv: [0, 32] }] },
      { name: 'tail', pivot: [0, 3, 11], rot: [0.52, 0, 0], boxes: [{ origin: [-1.5, 0, 0], size: [3, 14, 4], uv: [42, 36] }] },
      { name: 'right_hind_leg', pivot: [-4, 14, 7], boxes: [{ origin: [-1, 0, -2], size: [4, 11, 4], uv: [48, 21] }] },
      { name: 'left_hind_leg', pivot: [4, 14, 7], boxes: [{ origin: [-3, 0, -2], size: [4, 11, 4], uv: [48, 21], mirror: true }] },
      { name: 'right_front_leg', pivot: [-4, 14, -10], boxes: [{ origin: [-1, 0, -2], size: [4, 11, 4], uv: [48, 21] }] },
      { name: 'left_front_leg', pivot: [4, 14, -10], boxes: [{ origin: [-3, 0, -2], size: [4, 11, 4], uv: [48, 21], mirror: true }] },
    ],
  },
  {
    id: 'rabbit',
    label: 'Rabbit',
    category: 'passive',
    texWidth: 64,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [0, 16, -1],
        boxes: [
          { origin: [-2.5, -4, -5], size: [5, 4, 5], uv: [32, 0] },
          { origin: [-0.5, -2.5, -5.5], size: [1, 1, 1], uv: [32, 9] },
          { origin: [-2.5, -9, -1], size: [2, 5, 1], uv: [52, 0] },
          { origin: [0.5, -9, -1], size: [2, 5, 1], uv: [58, 0] },
        ],
      },
      { name: 'body', pivot: [0, 19, 8], rot: [-0.35, 0, 0], boxes: [{ origin: [-3, -2, -10], size: [6, 5, 10], uv: [0, 0] }] },
      { name: 'tail', pivot: [0, 20, 7], rot: [-0.35, 0, 0], boxes: [{ origin: [-1.5, -1.5, 0], size: [3, 3, 2], uv: [52, 6] }] },
      { name: 'right_arm', pivot: [-3, 17, -1], boxes: [{ origin: [-1, 0, -1], size: [2, 7, 2], uv: [0, 15] }] },
      { name: 'left_arm', pivot: [3, 17, -1], boxes: [{ origin: [-1, 0, -1], size: [2, 7, 2], uv: [8, 15] }] },
      { name: 'right_hind_foot', pivot: [-3, 23, 3], boxes: [{ origin: [-1, 0, -5], size: [2, 1, 7], uv: [8, 24] }] },
      { name: 'left_hind_foot', pivot: [3, 23, 3], boxes: [{ origin: [-1, 0, -5], size: [2, 1, 7], uv: [26, 24] }] },
    ],
  },
  {
    id: 'cat',
    label: 'Cat / Ocelot',
    category: 'passive',
    texWidth: 64,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [0, 15, -9],
        boxes: [
          { origin: [-2.5, -2, -3], size: [5, 4, 5], uv: [0, 0] },
          { origin: [-1.5, 0, -4], size: [3, 2, 2], uv: [0, 24] },
          { origin: [-2, -3, 0], size: [1, 1, 2], uv: [0, 10] },
          { origin: [1, -3, 0], size: [1, 1, 2], uv: [6, 10] },
        ],
      },
      { name: 'body', pivot: [0, 12, -10], rot: [Math.PI / 2, 0, 0], boxes: [{ origin: [-2, 3, -8], size: [4, 16, 6], uv: [20, 0] }] },
      { name: 'tail1', pivot: [0, 15, 8], rot: [0.9, 0, 0], boxes: [{ origin: [-0.5, 0, 0], size: [1, 8, 1], uv: [0, 15] }] },
      { name: 'tail2', pivot: [0, 20, 14], rot: [1.7, 0, 0], boxes: [{ origin: [-0.5, 0, 0], size: [1, 8, 1], uv: [4, 15] }] },
      { name: 'right_hind_leg', pivot: [-1.1, 18, 5], boxes: [{ origin: [-1, 0, -1], size: [2, 6, 2], uv: [8, 13] }] },
      { name: 'left_hind_leg', pivot: [1.1, 18, 5], boxes: [{ origin: [-1, 0, -1], size: [2, 6, 2], uv: [8, 13] }] },
      { name: 'right_front_leg', pivot: [-1.2, 14, -4], boxes: [{ origin: [-1, 0, -1], size: [2, 10, 2], uv: [40, 0] }] },
      { name: 'left_front_leg', pivot: [1.2, 14, -4], boxes: [{ origin: [-1, 0, -1], size: [2, 10, 2], uv: [40, 0] }] },
    ],
  },
  {
    id: 'wolf',
    label: 'Wolf',
    category: 'passive',
    texWidth: 64,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [-1, 13.5, -7],
        boxes: [
          { origin: [-2, -3, -2], size: [6, 6, 4], uv: [0, 0] },
          { origin: [-2, -5, 0], size: [2, 2, 1], uv: [16, 14] },
          { origin: [2, -5, 0], size: [2, 2, 1], uv: [16, 14] },
          { origin: [-0.5, 0, -5], size: [3, 3, 4], uv: [0, 10] },
        ],
      },
      { name: 'upper_body', pivot: [-1, 14, -3], rot: [Math.PI / 2, 0, 0], boxes: [{ origin: [-3, -3, -3], size: [8, 6, 7], uv: [21, 0] }] },
      { name: 'body', pivot: [0, 14, 2], rot: [Math.PI / 2, 0, 0], boxes: [{ origin: [-3, -2, -3], size: [6, 9, 6], uv: [18, 14] }] },
      { name: 'right_hind_leg', pivot: [-2.5, 16, 7], boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [0, 18] }] },
      { name: 'left_hind_leg', pivot: [0.5, 16, 7], boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [0, 18] }] },
      { name: 'right_front_leg', pivot: [-2.5, 16, -4], boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [0, 18] }] },
      { name: 'left_front_leg', pivot: [0.5, 16, -4], boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [0, 18] }] },
      { name: 'tail', pivot: [-1, 12, 8], rot: [0.6, 0, 0], boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [9, 18] }] },
    ],
  },
  {
    id: 'fox',
    label: 'Fox',
    category: 'passive',
    texWidth: 48,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [-1, 16.5, -3],
        boxes: [
          { origin: [-3, -2, -5], size: [8, 6, 6], uv: [1, 5] },
          { origin: [-3, -4, -4], size: [2, 2, 1], uv: [8, 1] },
          { origin: [3, -4, -4], size: [2, 2, 1], uv: [15, 1] },
          { origin: [-1, 2, -8], size: [4, 2, 3], uv: [6, 18] },
        ],
      },
      { name: 'body', pivot: [0, 16, 3.5], rot: [Math.PI / 2, 0, 0], boxes: [{ origin: [-3, -3, -3], size: [6, 11, 6], uv: [24, 15] }] },
      { name: 'tail', pivot: [0, 16, 9], rot: [Math.PI / 2, 0, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 9, 5], uv: [30, 0] }] },
      { name: 'right_hind_leg', pivot: [-3, 17.5, 7], boxes: [{ origin: [0, 0, -1], size: [2, 6, 2], uv: [13, 24] }] },
      { name: 'left_hind_leg', pivot: [1, 17.5, 7], boxes: [{ origin: [0, 0, -1], size: [2, 6, 2], uv: [4, 24] }] },
      { name: 'right_front_leg', pivot: [-3, 17.5, -1], boxes: [{ origin: [0, 0, -1], size: [2, 6, 2], uv: [13, 24] }] },
      { name: 'left_front_leg', pivot: [1, 17.5, -1], boxes: [{ origin: [0, 0, -1], size: [2, 6, 2], uv: [4, 24] }] },
    ],
  },
  {
    id: 'panda',
    label: 'Panda',
    category: 'passive',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 11.5, -17],
        boxes: [
          { origin: [-6.5, -5, -7.5], size: [13, 10, 9], uv: [0, 6] },
          { origin: [-3.5, 0, -9.5], size: [7, 5, 2], uv: [45, 16] },
          { origin: [-8.5, -8, -1.5], size: [5, 4, 1], uv: [52, 25] },
          { origin: [3.5, -8, -1.5], size: [5, 4, 1], uv: [52, 25] },
        ],
      },
      { name: 'body', pivot: [0, 10, 0], rot: [Math.PI / 2, 0, 0], boxes: [{ origin: [-9.5, -13, -6.5], size: [19, 26, 13], uv: [0, 25] }] },
      { name: 'right_hind_leg', pivot: [-5.5, 15, 9], boxes: [{ origin: [-3, 0, -3], size: [6, 9, 6], uv: [40, 0] }] },
      { name: 'left_hind_leg', pivot: [5.5, 15, 9], boxes: [{ origin: [-3, 0, -3], size: [6, 9, 6], uv: [40, 0] }] },
      { name: 'right_front_leg', pivot: [-5.5, 15, -9], boxes: [{ origin: [-3, 0, -3], size: [6, 9, 6], uv: [40, 0] }] },
      { name: 'left_front_leg', pivot: [5.5, 15, -9], boxes: [{ origin: [-3, 0, -3], size: [6, 9, 6], uv: [40, 0] }] },
    ],
  },
  {
    id: 'polar_bear',
    label: 'Polar Bear',
    category: 'passive',
    texWidth: 128,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 10, -16],
        boxes: [
          { origin: [-3.5, -3, -3], size: [7, 7, 7], uv: [0, 0] },
          { origin: [-2.5, 1, -6], size: [5, 3, 3], uv: [0, 44] },
          { origin: [-4.5, -4, -1], size: [2, 2, 1], uv: [26, 0] },
          { origin: [2.5, -4, -1], size: [2, 2, 1], uv: [26, 0], mirror: true },
        ],
      },
      {
        name: 'body',
        pivot: [-2, 9, 12],
        rot: [Math.PI / 2, 0, 0],
        boxes: [
          { origin: [-5, -13, -7], size: [14, 14, 11], uv: [0, 19] },
          { origin: [-4, -25, -7], size: [12, 12, 10], uv: [39, 0] },
        ],
      },
      { name: 'right_hind_leg', pivot: [-4.5, 14, 6], boxes: [{ origin: [-2, 0, -2], size: [4, 10, 8], uv: [50, 22] }] },
      { name: 'left_hind_leg', pivot: [4.5, 14, 6], boxes: [{ origin: [-2, 0, -2], size: [4, 10, 8], uv: [50, 22] }] },
      { name: 'right_front_leg', pivot: [-3.5, 14, -8], boxes: [{ origin: [-2, 0, -2], size: [4, 10, 6], uv: [50, 40] }] },
      { name: 'left_front_leg', pivot: [3.5, 14, -8], boxes: [{ origin: [-2, 0, -2], size: [4, 10, 6], uv: [50, 40] }] },
    ],
  },
  {
    id: 'goat',
    label: 'Goat',
    category: 'passive',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [1, 10, -2],
        rot: [0.96, 0, 0],
        boxes: [
          { origin: [-3, -4, -10], size: [5, 7, 10], uv: [34, 46] },
          { origin: [-1.5, -10, -6.5], size: [2, 7, 2], uv: [12, 55] },
          { origin: [0.5, -10, -6.5], size: [2, 7, 2], uv: [12, 55] },
          { origin: [-6, -5, -4], size: [3, 2, 1], uv: [2, 61] },
          { origin: [2, -5, -4], size: [3, 2, 1], uv: [2, 61], mirror: true },
        ],
      },
      { name: 'body', pivot: [0, 24, 0], boxes: [{ origin: [-4, -17, -7], size: [9, 11, 16], uv: [1, 1] }] },
      { name: 'right_hind_leg', pivot: [-3, 14, 4], boxes: [{ origin: [0, 4, 0], size: [3, 6, 3], uv: [36, 29] }] },
      { name: 'left_hind_leg', pivot: [1, 14, 4], boxes: [{ origin: [0, 4, 0], size: [3, 6, 3], uv: [49, 29] }] },
      { name: 'right_front_leg', pivot: [-3, 14, -6], boxes: [{ origin: [0, 0, 0], size: [3, 10, 3], uv: [49, 2] }] },
      { name: 'left_front_leg', pivot: [1, 14, -6], boxes: [{ origin: [0, 0, 0], size: [3, 10, 3], uv: [35, 2] }] },
    ],
  },
  {
    id: 'frog',
    label: 'Frog',
    category: 'passive',
    texWidth: 48,
    texHeight: 48,
    parts: [
      {
        name: 'body',
        pivot: [0, 22, 4],
        boxes: [
          { origin: [-3.5, -2, -8], size: [7, 3, 9], uv: [3, 1] },
          { origin: [-3.5, -4, -8], size: [7, 2, 9], uv: [23, 22] },
        ],
      },
      {
        name: 'eyes',
        pivot: [0, 18, -1],
        boxes: [
          { origin: [-3.5, -2, -2], size: [3, 2, 3], uv: [0, 5] },
          { origin: [0.5, -2, -2], size: [3, 2, 3], uv: [0, 0] },
        ],
      },
      { name: 'right_arm', pivot: [-4, 21, -2.5], boxes: [{ origin: [-1, 0, -1], size: [2, 3, 3], uv: [0, 38] }] },
      { name: 'left_arm', pivot: [4, 21, -2.5], boxes: [{ origin: [-1, 0, -1], size: [2, 3, 3], uv: [0, 32] }] },
      { name: 'right_leg', pivot: [-3.5, 21, 4], boxes: [{ origin: [-3, 0, -2], size: [3, 3, 4], uv: [0, 25] }] },
      { name: 'left_leg', pivot: [3.5, 21, 4], boxes: [{ origin: [0, 0, -2], size: [3, 3, 4], uv: [14, 25] }] },
    ],
  },
  {
    id: 'camel',
    label: 'Camel',
    category: 'passive',
    texWidth: 128,
    texHeight: 128,
    parts: [
      {
        name: 'body',
        pivot: [0, 4, 9.5],
        boxes: [
          { origin: [-7.5, -12, -23.5], size: [15, 12, 27], uv: [0, 25] },
          { origin: [-4.5, -17, -15.5], size: [9, 5, 11], uv: [74, 0] },
        ],
      },
      {
        name: 'head',
        pivot: [0, 1, -13],
        boxes: [
          { origin: [-4, -3, -15], size: [8, 14, 7], uv: [60, 24] },
          { origin: [-3.5, -18, -15], size: [7, 15, 7], uv: [21, 0] },
          { origin: [-2.5, -18, -21], size: [5, 5, 6], uv: [50, 0] },
        ],
      },
      { name: 'right_hind_leg', pivot: [-4.9, 1, 9.5], boxes: [{ origin: [-2.5, 0, -2.5], size: [5, 21, 5], uv: [94, 16] }] },
      { name: 'left_hind_leg', pivot: [4.9, 1, 9.5], boxes: [{ origin: [-2.5, 0, -2.5], size: [5, 21, 5], uv: [58, 16] }] },
      { name: 'right_front_leg', pivot: [-4.9, 1, -10.5], boxes: [{ origin: [-2.5, 0, -2.5], size: [5, 21, 5], uv: [0, 26] }] },
      { name: 'left_front_leg', pivot: [4.9, 1, -10.5], boxes: [{ origin: [-2.5, 0, -2.5], size: [5, 21, 5], uv: [0, 0] }] },
    ],
  },
  {
    id: 'sniffer',
    label: 'Sniffer',
    category: 'passive',
    texWidth: 192,
    texHeight: 192,
    parts: [
      { name: 'body', pivot: [0, 4, 0], boxes: [{ origin: [-12.5, -14, -20], size: [25, 24, 40], uv: [62, 68] }] },
      {
        name: 'head',
        pivot: [0, 6.5, -19.5],
        boxes: [
          { origin: [-6.5, -7.5, -11.5], size: [13, 18, 11], uv: [8, 15] },
          { origin: [-6.5, -5.5, -20.5], size: [13, 12, 9], uv: [10, 45] },
        ],
      },
      { name: 'right_front_leg', pivot: [-7.5, 14, -15], boxes: [{ origin: [-3.5, 0, -4], size: [7, 10, 8], uv: [32, 87] }] },
      { name: 'left_front_leg', pivot: [7.5, 14, -15], boxes: [{ origin: [-3.5, 0, -4], size: [7, 10, 8], uv: [0, 87] }] },
      { name: 'right_middle_leg', pivot: [-7.5, 14, 0], boxes: [{ origin: [-3.5, 0, -4], size: [7, 10, 8], uv: [32, 105] }] },
      { name: 'left_middle_leg', pivot: [7.5, 14, 0], boxes: [{ origin: [-3.5, 0, -4], size: [7, 10, 8], uv: [0, 105] }] },
      { name: 'right_hind_leg', pivot: [-7.5, 14, 15], boxes: [{ origin: [-3.5, 0, -4], size: [7, 10, 8], uv: [32, 123] }] },
      { name: 'left_hind_leg', pivot: [7.5, 14, 15], boxes: [{ origin: [-3.5, 0, -4], size: [7, 10, 8], uv: [0, 123] }] },
    ],
  },
  {
    id: 'armadillo',
    label: 'Armadillo',
    category: 'passive',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'body',
        pivot: [0, 21, 4],
        boxes: [
          { origin: [-4, -7, -10], size: [8, 8, 12], uv: [0, 20] },
          { origin: [-4, -7, -10], size: [8, 8, 12], uv: [0, 40], inflate: 0.3 },
        ],
      },
      { name: 'head', pivot: [0, 19, -5], boxes: [{ origin: [-1.5, -1, -5], size: [3, 5, 2], uv: [43, 15] }] },
      { name: 'tail', pivot: [0, 21, 6], boxes: [{ origin: [-1, 0, -1], size: [2, 6, 2], uv: [44, 0] }] },
      { name: 'right_front_leg', pivot: [-2, 21, -4], boxes: [{ origin: [-1, 0, -1], size: [2, 3, 2], uv: [51, 31] }] },
      { name: 'left_front_leg', pivot: [2, 21, -4], boxes: [{ origin: [-1, 0, -1], size: [2, 3, 2], uv: [42, 31] }] },
      { name: 'right_hind_leg', pivot: [-2, 21, 4], boxes: [{ origin: [-1, 0, -1], size: [2, 3, 2], uv: [51, 31] }] },
      { name: 'left_hind_leg', pivot: [2, 21, 4], boxes: [{ origin: [-1, 0, -1], size: [2, 3, 2], uv: [42, 31] }] },
    ],
  },
  {
    id: 'strider',
    label: 'Strider',
    category: 'passive',
    texWidth: 64,
    texHeight: 128,
    parts: [
      { name: 'body', pivot: [0, 1, 0], boxes: [{ origin: [-8, -6, -8], size: [16, 14, 16], uv: [0, 0] }] },
      { name: 'right_leg', pivot: [-4, 8, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 16, 4], uv: [0, 32] }] },
      { name: 'left_leg', pivot: [4, 8, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 16, 4], uv: [0, 55] }] },
      { name: 'bristle_left', pivot: [8, -2, 0], rot: [0, 0, -1.1], boxes: [{ origin: [0, 0, -8], size: [12, 0, 16], uv: [16, 33] }] },
      { name: 'bristle_right', pivot: [-8, -2, 0], rot: [0, 0, 1.1], boxes: [{ origin: [-12, 0, -8], size: [12, 0, 16], uv: [16, 49] }] },
    ],
  },
  {
    id: 'turtle',
    label: 'Turtle',
    category: 'passive',
    texWidth: 128,
    texHeight: 64,
    parts: [
      { name: 'head', pivot: [0, 19, -10], boxes: [{ origin: [-3, -1, -3], size: [6, 5, 6], uv: [3, 0] }] },
      { name: 'body', pivot: [0, 11, -10], rot: [Math.PI / 2, 0, 0], boxes: [{ origin: [-9.5, 3, -20], size: [19, 20, 6], uv: [7, 37] }] },
      { name: 'right_front_leg', pivot: [-5, 21, -4], boxes: [{ origin: [-13, 0, -2], size: [13, 1, 5], uv: [27, 30] }] },
      { name: 'left_front_leg', pivot: [5, 21, -4], boxes: [{ origin: [0, 0, -2], size: [13, 1, 5], uv: [27, 24] }] },
      { name: 'right_hind_leg', pivot: [-3.5, 22, 11], boxes: [{ origin: [-2, 0, 0], size: [4, 1, 10], uv: [1, 23] }] },
      { name: 'left_hind_leg', pivot: [3.5, 22, 11], boxes: [{ origin: [-2, 0, 0], size: [4, 1, 10], uv: [1, 12] }] },
    ],
  },
  {
    id: 'bee',
    label: 'Bee',
    category: 'passive',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'body',
        pivot: [0, 19, 0],
        boxes: [
          { origin: [-3.5, -4, -5], size: [7, 7, 10], uv: [0, 0] },
          { origin: [0, -1, 5], size: [0, 1, 2], uv: [26, 7] },
        ],
      },
      { name: 'left_antenna', pivot: [0, 17, -5], boxes: [{ origin: [1.5, -2, -3], size: [1, 2, 3], uv: [2, 0] }] },
      { name: 'right_antenna', pivot: [0, 17, -5], boxes: [{ origin: [-2.5, -2, -3], size: [1, 2, 3], uv: [2, 3] }] },
      { name: 'right_wing', pivot: [-1.5, 15, -3], rot: [0, -0.26, 0], translucent: true, boxes: [{ origin: [-9, 0, 0], size: [9, 0, 6], uv: [0, 18] }] },
      { name: 'left_wing', pivot: [1.5, 15, -3], rot: [0, 0.26, 0], translucent: true, boxes: [{ origin: [0, 0, 0], size: [9, 0, 6], uv: [0, 18], mirror: true }] },
      { name: 'front_legs', pivot: [0, 22, -2], boxes: [{ origin: [-2.5, 0, 0], size: [5, 2, 0], uv: [26, 1] }] },
      { name: 'middle_legs', pivot: [0, 22, 0], boxes: [{ origin: [-2.5, 0, 0], size: [5, 2, 0], uv: [26, 3] }] },
      { name: 'back_legs', pivot: [0, 22, 2], boxes: [{ origin: [-2.5, 0, 0], size: [5, 2, 0], uv: [26, 5] }] },
    ],
  },
  {
    id: 'parrot',
    label: 'Parrot',
    category: 'passive',
    texWidth: 32,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [0, 15.69, -2.76],
        boxes: [
          { origin: [-1, -1.5, -1], size: [2, 3, 2], uv: [2, 2] },
          { origin: [-1, -2.5, -2], size: [2, 1, 4], uv: [10, 0] },
          { origin: [-0.5, -0.5, -2], size: [1, 2, 1], uv: [11, 7] },
          { origin: [-0.5, -1.5, -3], size: [1, 2, 1], uv: [16, 7] },
        ],
      },
      { name: 'body', pivot: [0, 16.5, -1], rot: [0.49, 0, 0], boxes: [{ origin: [-1.5, 0, -1.5], size: [3, 6, 3], uv: [2, 8] }] },
      { name: 'tail', pivot: [0, 21.07, 1.16], rot: [1.01, 0, 0], boxes: [{ origin: [-1.5, -1, -0.5], size: [3, 4, 1], uv: [22, 1] }] },
      { name: 'left_wing', pivot: [1.5, 16.94, -2.76], rot: [0.6, 0, 0], boxes: [{ origin: [-0.5, 0, -1.5], size: [1, 5, 3], uv: [19, 8] }] },
      { name: 'right_wing', pivot: [-1.5, 16.94, -2.76], rot: [0.6, 0, 0], boxes: [{ origin: [-0.5, 0, -1.5], size: [1, 5, 3], uv: [19, 8] }] },
      { name: 'left_leg', pivot: [1, 22, -1], boxes: [{ origin: [-0.5, 0, -0.5], size: [1, 2, 1], uv: [14, 18] }] },
      { name: 'right_leg', pivot: [-1, 22, -1], boxes: [{ origin: [-0.5, 0, -0.5], size: [1, 2, 1], uv: [14, 18] }] },
    ],
  },
  {
    id: 'bat',
    label: 'Bat',
    category: 'passive',
    texWidth: 32,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [0, 17, 0],
        boxes: [
          { origin: [-2, -3, -1], size: [4, 3, 2], uv: [0, 7] },
          { origin: [-2, -5, 0], size: [2, 2, 1], uv: [1, 15] },
          { origin: [0, -5, 0], size: [2, 2, 1], uv: [8, 15] },
        ],
      },
      { name: 'body', pivot: [0, 17, 0], boxes: [{ origin: [-1.5, 0, -1], size: [3, 5, 2], uv: [0, 0] }] },
      { name: 'feet', pivot: [0, 22, 0], boxes: [{ origin: [-1.5, 0, 0], size: [3, 2, 0], uv: [16, 16] }] },
      { name: 'right_wing', pivot: [-1.5, 17, 0], boxes: [{ origin: [-6, -2, 0], size: [6, 7, 0], uv: [12, 0] }] },
      { name: 'left_wing', pivot: [1.5, 17, 0], boxes: [{ origin: [0, -2, 0], size: [6, 7, 0], uv: [12, 7] }] },
    ],
  },
  {
    id: 'allay',
    label: 'Allay / Vex',
    category: 'passive',
    texWidth: 32,
    texHeight: 32,
    parts: [
      { name: 'head', pivot: [0, 18, 0], boxes: [{ origin: [-2.5, -5, -2.5], size: [5, 5, 5], uv: [0, 0] }] },
      { name: 'body', pivot: [0, 18, 0], boxes: [{ origin: [-1.5, 0, -1], size: [3, 4, 2], uv: [0, 10] }, { origin: [-1.5, 0, -1], size: [3, 5, 2], uv: [0, 16], inflate: -0.2 }] },
      { name: 'right_arm', pivot: [-1.75, 18.5, 0], boxes: [{ origin: [-0.75, -0.5, -1], size: [1, 4, 2], uv: [23, 0] }] },
      { name: 'left_arm', pivot: [1.75, 18.5, 0], boxes: [{ origin: [-0.25, -0.5, -1], size: [1, 4, 2], uv: [23, 6] }] },
      { name: 'right_wing', pivot: [-0.5, 18, 1], rot: [0.43, -0.6, 0], translucent: true, boxes: [{ origin: [0, -1, 0], size: [0, 5, 8], uv: [16, 14] }] },
      { name: 'left_wing', pivot: [0.5, 18, 1], rot: [0.43, 0.6, 0], translucent: true, boxes: [{ origin: [0, -1, 0], size: [0, 5, 8], uv: [16, 14] }] },
    ],
  },
  {
    id: 'llama',
    label: 'Llama / Trader Llama',
    category: 'passive',
    texWidth: 128,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 7, -6],
        boxes: [
          { origin: [-2, -14, -10], size: [4, 4, 9], uv: [0, 0] },
          { origin: [-4, -16, -6], size: [8, 18, 6], uv: [0, 14] },
          { origin: [-4, -19, -4], size: [3, 3, 2], uv: [17, 0] },
          { origin: [1, -19, -4], size: [3, 3, 2], uv: [17, 0] },
        ],
      },
      { name: 'body', pivot: [0, 5, 2], rot: [Math.PI / 2, 0, 0], boxes: [{ origin: [-6, -10, -7], size: [12, 18, 10], uv: [29, 0] }] },
      { name: 'right_hind_leg', pivot: [-3.5, 10, 6], boxes: [{ origin: [-2, 0, -2], size: [4, 14, 4], uv: [29, 29] }] },
      { name: 'left_hind_leg', pivot: [3.5, 10, 6], boxes: [{ origin: [-2, 0, -2], size: [4, 14, 4], uv: [29, 29] }] },
      { name: 'right_front_leg', pivot: [-3.5, 10, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 14, 4], uv: [29, 29] }] },
      { name: 'left_front_leg', pivot: [3.5, 10, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 14, 4], uv: [29, 29] }] },
    ],
  },
  {
    id: 'ghast',
    label: 'Ghast / Happy Ghast',
    category: 'passive',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'body', pivot: [0, 8, 0], boxes: [{ origin: [-8, -8, -8], size: [16, 16, 16], uv: [0, 0] }] },
      { name: 't0', pivot: [-5.5, 15, -5], rot: [0.15, 0, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 9, 2], uv: [0, 0] }] },
      { name: 't1', pivot: [-1.5, 15, -5], rot: [0.05, 0, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 11, 2], uv: [0, 0] }] },
      { name: 't2', pivot: [2.5, 15, -5], rot: [0.18, 0, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 0] }] },
      { name: 't3', pivot: [5.5, 15, 0], rot: [0.1, 0, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 10, 2], uv: [0, 0] }] },
      { name: 't4', pivot: [-5.5, 15, 0], rot: [-0.08, 0, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 12, 2], uv: [0, 0] }] },
      { name: 't5', pivot: [-2.5, 15, 5], rot: [0.14, 0, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 11, 2], uv: [0, 0] }] },
      { name: 't6', pivot: [2.5, 15, 5], rot: [-0.12, 0, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 9, 2], uv: [0, 0] }] },
    ],
  },

  // ================= HOSTILE & NEUTRAL MOBS (16) =================
  {
    id: 'creeper',
    label: 'Creeper',
    category: 'hostile',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'head', pivot: [0, 6, 0], boxes: [{ origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] }] },
      { name: 'body', pivot: [0, 6, 0], boxes: [{ origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16] }] },
      { name: 'right_hind_leg', pivot: [-2, 18, 4], boxes: [{ origin: [-2, 0, -2], size: [4, 6, 4], uv: [0, 16] }] },
      { name: 'left_hind_leg', pivot: [2, 18, 4], boxes: [{ origin: [-2, 0, -2], size: [4, 6, 4], uv: [0, 16] }] },
      { name: 'right_front_leg', pivot: [-2, 18, -4], boxes: [{ origin: [-2, 0, -2], size: [4, 6, 4], uv: [0, 16] }] },
      { name: 'left_front_leg', pivot: [2, 18, -4], boxes: [{ origin: [-2, 0, -2], size: [4, 6, 4], uv: [0, 16] }] },
    ],
  },
  {
    id: 'spider',
    label: 'Spider / Cave Spider',
    category: 'hostile',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'head', pivot: [0, 15, -3], boxes: [{ origin: [-4, -4, -8], size: [8, 8, 8], uv: [32, 4] }] },
      { name: 'body0', pivot: [0, 15, 0], boxes: [{ origin: [-3, -3, -3], size: [6, 6, 6], uv: [0, 0] }] },
      { name: 'body1', pivot: [0, 15, 9], boxes: [{ origin: [-5, -4, -6], size: [10, 8, 12], uv: [0, 12] }] },
      { name: 'leg0', pivot: [-4, 15, 2], rot: [0, 0.785, -0.785], boxes: [{ origin: [-15, -1, -1], size: [16, 2, 2], uv: [18, 0] }] },
      { name: 'leg1', pivot: [4, 15, 2], rot: [0, -0.785, 0.785], boxes: [{ origin: [-1, -1, -1], size: [16, 2, 2], uv: [18, 0] }] },
      { name: 'leg2', pivot: [-4, 15, 1], rot: [0, 0.39, -0.58], boxes: [{ origin: [-15, -1, -1], size: [16, 2, 2], uv: [18, 0] }] },
      { name: 'leg3', pivot: [4, 15, 1], rot: [0, -0.39, 0.58], boxes: [{ origin: [-1, -1, -1], size: [16, 2, 2], uv: [18, 0] }] },
      { name: 'leg4', pivot: [-4, 15, 0], rot: [0, -0.39, -0.58], boxes: [{ origin: [-15, -1, -1], size: [16, 2, 2], uv: [18, 0] }] },
      { name: 'leg5', pivot: [4, 15, 0], rot: [0, 0.39, 0.58], boxes: [{ origin: [-1, -1, -1], size: [16, 2, 2], uv: [18, 0] }] },
      { name: 'leg6', pivot: [-4, 15, -1], rot: [0, -0.785, -0.785], boxes: [{ origin: [-15, -1, -1], size: [16, 2, 2], uv: [18, 0] }] },
      { name: 'leg7', pivot: [4, 15, -1], rot: [0, 0.785, 0.785], boxes: [{ origin: [-1, -1, -1], size: [16, 2, 2], uv: [18, 0] }] },
    ],
  },
  {
    id: 'enderman',
    label: 'Enderman',
    category: 'hostile',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'head', pivot: [0, -14, 0], boxes: [{ origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] }] },
      { name: 'body', pivot: [0, -14, 0], boxes: [{ origin: [-4, 0, -2], size: [8, 12, 4], uv: [32, 16] }] },
      { name: 'right_arm', pivot: [-5, -12, 0], boxes: [{ origin: [-1, -2, -1], size: [2, 30, 2], uv: [56, 0] }] },
      { name: 'left_arm', pivot: [5, -12, 0], boxes: [{ origin: [-1, -2, -1], size: [2, 30, 2], uv: [56, 0], mirror: true }] },
      { name: 'right_leg', pivot: [-2, -2, 0], boxes: [{ origin: [-1, -4, -1], size: [2, 30, 2], uv: [56, 0] }] },
      { name: 'left_leg', pivot: [2, -2, 0], boxes: [{ origin: [-1, -4, -1], size: [2, 30, 2], uv: [56, 0], mirror: true }] },
    ],
  },
  {
    id: 'slime',
    label: 'Slime / Magma Cube',
    category: 'hostile',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'inner', pivot: [0, 20, 0], boxes: [{ origin: [-3, -3, -3], size: [6, 6, 6], uv: [0, 16] }] },
      { name: 'outer', pivot: [0, 20, 0], translucent: true, boxes: [{ origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0] }] },
    ],
  },
  {
    id: 'blaze',
    label: 'Blaze',
    category: 'hostile',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'head', pivot: [0, 0, 0], boxes: [{ origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0] }] },
      { name: 'rod0', pivot: [0, -2, -9], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod1', pivot: [9, -2, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod2', pivot: [0, -2, 9], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod3', pivot: [-9, -2, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod4', pivot: [5, 4, -5], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod5', pivot: [5, 4, 5], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod6', pivot: [-5, 4, 5], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod7', pivot: [-5, 4, -5], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod8', pivot: [0, 11, -4], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod9', pivot: [4, 11, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod10', pivot: [0, 11, 4], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
      { name: 'rod11', pivot: [-4, 11, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 8, 2], uv: [0, 16] }] },
    ],
  },
  {
    id: 'breeze',
    label: 'Breeze',
    category: 'hostile',
    texWidth: 32,
    texHeight: 32,
    parts: [
      {
        name: 'head',
        pivot: [0, 4, 0],
        boxes: [
          { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] },
          { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 16], inflate: 0.45 },
        ],
      },
      { name: 'rod0', pivot: [-4, 8, -4], rot: [0.15, 0, -0.15], boxes: [{ origin: [-1, -2, -1], size: [2, 8, 2], uv: [0, 17] }] },
      { name: 'rod1', pivot: [4, 8, -4], rot: [0.15, 0, 0.15], boxes: [{ origin: [-1, -2, -1], size: [2, 8, 2], uv: [0, 17] }] },
      { name: 'rod2', pivot: [0, 8, 5], rot: [-0.15, 0, 0], boxes: [{ origin: [-1, -2, -1], size: [2, 8, 2], uv: [0, 17] }] },
    ],
  },
  {
    id: 'phantom',
    label: 'Phantom',
    category: 'hostile',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'head', pivot: [0, 1, -7], boxes: [{ origin: [-4, -2, -5], size: [7, 3, 5], uv: [0, 0] }] },
      { name: 'body', pivot: [0, 0, 0], boxes: [{ origin: [-3, -2, -8], size: [5, 3, 9], uv: [0, 8] }] },
      { name: 'tail1', pivot: [0, 0, 1], boxes: [{ origin: [-2, 0, 0], size: [3, 2, 6], uv: [3, 20] }] },
      { name: 'tail2', pivot: [0, 0.5, 7], boxes: [{ origin: [-1, 0, 0], size: [1, 1, 6], uv: [4, 29] }] },
      {
        name: 'left_wing',
        pivot: [2, -2, -8],
        boxes: [
          { origin: [0, 0, 0], size: [6, 2, 9], uv: [23, 12] },
          { origin: [6, 0, 0], size: [13, 1, 9], uv: [16, 24] },
        ],
      },
      {
        name: 'right_wing',
        pivot: [-3, -2, -8],
        boxes: [
          { origin: [-6, 0, 0], size: [6, 2, 9], uv: [23, 12], mirror: true },
          { origin: [-19, 0, 0], size: [13, 1, 9], uv: [16, 24], mirror: true },
        ],
      },
    ],
  },
  {
    id: 'silverfish',
    label: 'Silverfish / Endermite',
    category: 'hostile',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'seg0', pivot: [0, 22, -3.5], boxes: [{ origin: [-1.5, 0, -1], size: [3, 2, 2], uv: [0, 0] }] },
      { name: 'seg1', pivot: [0, 21, -1.5], boxes: [{ origin: [-2, 0, -1], size: [4, 3, 2], uv: [0, 4] }] },
      { name: 'seg2', pivot: [0, 20, 1], boxes: [{ origin: [-3, 0, -1.5], size: [6, 4, 3], uv: [0, 9] }] },
      { name: 'seg3', pivot: [0, 21, 4], boxes: [{ origin: [-1.5, 0, -1.5], size: [3, 3, 3], uv: [0, 16] }] },
      { name: 'seg4', pivot: [0, 22, 7], boxes: [{ origin: [-1, 0, -1.5], size: [2, 2, 3], uv: [0, 22] }] },
      { name: 'seg5', pivot: [0, 23, 9.5], boxes: [{ origin: [-1, 0, -1], size: [2, 1, 2], uv: [11, 0] }] },
    ],
  },
  {
    id: 'shulker',
    label: 'Shulker (Shell + Head)',
    category: 'hostile',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'base', pivot: [0, 24, 0], boxes: [{ origin: [-8, -8, -8], size: [16, 8, 16], uv: [0, 28] }] },
      { name: 'lid', pivot: [0, 24, 0], boxes: [{ origin: [-8, -19, -8], size: [16, 12, 16], uv: [0, 0] }] },
      { name: 'head', pivot: [0, 12, 0], boxes: [{ origin: [-3, -3, -3], size: [6, 6, 6], uv: [0, 52] }] },
    ],
  },
  {
    id: 'guardian',
    label: 'Guardian / Elder Guardian',
    category: 'hostile',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 16, 0],
        boxes: [
          { origin: [-6, -6, -8], size: [12, 12, 16], uv: [0, 0] },
          { origin: [-8, -6, -6], size: [2, 12, 12], uv: [0, 28] },
          { origin: [6, -6, -6], size: [2, 12, 12], uv: [0, 28], mirror: true },
          { origin: [-6, -8, -6], size: [12, 2, 12], uv: [16, 40] },
          { origin: [-6, 6, -6], size: [12, 2, 12], uv: [16, 40] },
        ],
      },
      { name: 'tail0', pivot: [0, 16, 8], boxes: [{ origin: [-2, -2, 0], size: [4, 4, 8], uv: [40, 0] }] },
      { name: 'tail1', pivot: [0, 16, 16], boxes: [{ origin: [-1.5, -1.5, 0], size: [3, 3, 7], uv: [0, 54] }] },
      { name: 'tail2', pivot: [0, 16, 23], boxes: [{ origin: [-1, -1, 0], size: [2, 2, 6], uv: [41, 32] }, { origin: [0, -4.5, 3], size: [1, 9, 9], uv: [25, 19] }] },
    ],
  },
  {
    id: 'ravager',
    label: 'Ravager',
    category: 'hostile',
    texWidth: 128,
    texHeight: 128,
    parts: [
      {
        name: 'head',
        pivot: [0, -4, -14],
        boxes: [
          { origin: [-8, -8, -14], size: [16, 14, 16], uv: [0, 0] },
          { origin: [-2, 0, -18], size: [4, 8, 4], uv: [0, 0] },
          { origin: [-10, -14, -8], size: [2, 14, 4], uv: [74, 55] },
          { origin: [8, -14, -8], size: [2, 14, 4], uv: [74, 55], mirror: true },
        ],
      },
      {
        name: 'body',
        pivot: [0, 1, 3.5],
        rot: [Math.PI / 2, 0, 0],
        boxes: [
          { origin: [-7, -10, -7], size: [14, 16, 20], uv: [0, 55] },
          { origin: [-6, 6, -7], size: [12, 13, 18], uv: [0, 91] },
        ],
      },
      { name: 'right_hind_leg', pivot: [-8, -13, 18], boxes: [{ origin: [-4, 0, -4], size: [8, 37, 8], uv: [96, 0] }] },
      { name: 'left_hind_leg', pivot: [8, -13, 18], boxes: [{ origin: [-4, 0, -4], size: [8, 37, 8], uv: [96, 0], mirror: true }] },
      { name: 'right_front_leg', pivot: [-8, -13, -5], boxes: [{ origin: [-4, 0, -4], size: [8, 37, 8], uv: [64, 0] }] },
      { name: 'left_front_leg', pivot: [8, -13, -5], boxes: [{ origin: [-4, 0, -4], size: [8, 37, 8], uv: [64, 0], mirror: true }] },
    ],
  },
  {
    id: 'creaking',
    label: 'Creaking',
    category: 'hostile',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'head', pivot: [-3, -6, 0], boxes: [{ origin: [-3, -10, -3], size: [6, 10, 6], uv: [0, 0] }, { origin: [-3, -13, -3], size: [6, 3, 6], uv: [28, 31] }] },
      { name: 'body', pivot: [0, -6, 0], boxes: [{ origin: [-5, 0, -2.5], size: [10, 14, 5], uv: [0, 16] }] },
      { name: 'right_arm', pivot: [-6, -5, 0], boxes: [{ origin: [-3, -2, -1.5], size: [3, 21, 3], uv: [32, 0] }] },
      { name: 'left_arm', pivot: [6, -5, 0], boxes: [{ origin: [0, -2, -1.5], size: [3, 20, 3], uv: [44, 0] }] },
      { name: 'right_leg', pivot: [-2, 8, 0], boxes: [{ origin: [-1.5, 0, -1.5], size: [3, 16, 3], uv: [0, 35] }] },
      { name: 'left_leg', pivot: [2, 8, 0], boxes: [{ origin: [-1.5, 0, -1.5], size: [3, 16, 3], uv: [12, 35] }] },
    ],
  },
  {
    id: 'warden',
    label: 'Warden',
    category: 'hostile',
    texWidth: 128,
    texHeight: 128,
    parts: [
      {
        name: 'head',
        pivot: [0, -10, 0],
        boxes: [
          { origin: [-8, -16, -5], size: [16, 16, 10], uv: [0, 32] },
          { origin: [-16, -21, 0], size: [8, 12, 0], uv: [52, 32] },
          { origin: [8, -21, 0], size: [8, 12, 0], uv: [58, 0] },
        ],
      },
      { name: 'body', pivot: [0, -3, 0], boxes: [{ origin: [-9, -13, -4], size: [18, 21, 11], uv: [0, 0] }] },
      { name: 'right_arm', pivot: [-13, -10, 0], boxes: [{ origin: [-4, 0, -4], size: [8, 28, 8], uv: [44, 50] }] },
      { name: 'left_arm', pivot: [13, -10, 0], boxes: [{ origin: [-4, 0, -4], size: [8, 28, 8], uv: [0, 58] }] },
      { name: 'right_leg', pivot: [-6, 11, 0], boxes: [{ origin: [-3, 0, -3], size: [6, 13, 6], uv: [76, 48] }] },
      { name: 'left_leg', pivot: [6, 11, 0], boxes: [{ origin: [-3, 0, -3], size: [6, 13, 6], uv: [76, 76] }] },
    ],
  },
  {
    id: 'iron_golem',
    label: 'Iron Golem',
    category: 'hostile',
    texWidth: 128,
    texHeight: 128,
    parts: [
      {
        name: 'head',
        pivot: [0, -7, -2],
        boxes: [
          { origin: [-4, -12, -5.5], size: [8, 10, 8], uv: [0, 0] },
          { origin: [-1, -5, -7.5], size: [2, 4, 2], uv: [24, 0] },
        ],
      },
      {
        name: 'body',
        pivot: [0, -7, 0],
        boxes: [
          { origin: [-9, -2, -6], size: [18, 12, 11], uv: [0, 40] },
          { origin: [-4.5, 10, -3], size: [9, 5, 6], uv: [0, 70], inflate: 0.5 },
        ],
      },
      { name: 'right_arm', pivot: [0, -7, 0], boxes: [{ origin: [-13, -2.5, -3], size: [4, 30, 6], uv: [60, 21] }] },
      { name: 'left_arm', pivot: [0, -7, 0], boxes: [{ origin: [9, -2.5, -3], size: [4, 30, 6], uv: [60, 58] }] },
      { name: 'right_leg', pivot: [-4, 11, 0], boxes: [{ origin: [-3.5, -3, -3], size: [6, 16, 5], uv: [37, 0] }] },
      { name: 'left_leg', pivot: [5, 11, 0], boxes: [{ origin: [-3.5, -3, -3], size: [6, 16, 5], uv: [60, 0], mirror: true }] },
    ],
  },
  {
    id: 'snow_golem',
    label: 'Snow Golem',
    category: 'hostile',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'head', pivot: [0, 4, 0], boxes: [{ origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] }] },
      { name: 'upper_body', pivot: [0, 13, 0], boxes: [{ origin: [-5, -10, -5], size: [10, 10, 10], uv: [0, 16] }] },
      { name: 'lower_body', pivot: [0, 24, 0], boxes: [{ origin: [-6, -12, -6], size: [12, 12, 12], uv: [0, 36] }] },
      { name: 'right_arm', pivot: [-5, 6, 0], rot: [0, 0, 0.7], boxes: [{ origin: [-1, 0, -1], size: [12, 2, 2], uv: [32, 0] }] },
      { name: 'left_arm', pivot: [5, 6, 0], rot: [0, 0, -0.7], boxes: [{ origin: [-1, 0, -1], size: [12, 2, 2], uv: [32, 0] }] },
    ],
  },
  {
    id: 'hoglin',
    label: 'Hoglin / Zoglin',
    category: 'hostile',
    texWidth: 128,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 2, -8.5],
        rot: [0.87, 0, 0],
        boxes: [
          { origin: [-7, -3, -19], size: [14, 6, 19], uv: [61, 1] },
          { origin: [-8, -8, -13], size: [2, 11, 2], uv: [10, 13] },
          { origin: [6, -8, -13], size: [2, 11, 2], uv: [1, 13] },
        ],
      },
      { name: 'body', pivot: [0, 7, 4.5], boxes: [{ origin: [-8, -7, -13], size: [16, 14, 26], uv: [1, 1] }] },
      { name: 'right_front_leg', pivot: [-4, 10, -8.5], boxes: [{ origin: [-3, 0, -3], size: [6, 14, 6], uv: [66, 42] }] },
      { name: 'left_front_leg', pivot: [4, 10, -8.5], boxes: [{ origin: [-3, 0, -3], size: [6, 14, 6], uv: [41, 42] }] },
      { name: 'right_hind_leg', pivot: [-5, 13, 10], boxes: [{ origin: [-2.5, 0, -2.5], size: [5, 11, 5], uv: [21, 45] }] },
      { name: 'left_hind_leg', pivot: [5, 13, 10], boxes: [{ origin: [-2.5, 0, -2.5], size: [5, 11, 5], uv: [0, 45] }] },
    ],
  },

  // ================= AQUATIC MOBS (8) =================
  {
    id: 'squid',
    label: 'Squid / Glow Squid',
    category: 'aquatic',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'body', pivot: [0, 4, 0], boxes: [{ origin: [-6, -8, -6], size: [12, 16, 12], uv: [0, 0] }] },
      ...Array.from({ length: 8 }, (_, i) => {
        const ang = (i * Math.PI * 2) / 8;
        return {
          name: `tentacle${i}`,
          pivot: [Math.cos(ang) * 5, 11, Math.sin(ang) * 5] as [number, number, number],
          rot: [0, -ang + Math.PI / 2, 0] as [number, number, number],
          boxes: [{ origin: [-1, 0, -1], size: [2, 18, 2], uv: [48, 0] } as JavaBoxDef],
        };
      }),
    ],
  },
  {
    id: 'axolotl',
    label: 'Axolotl',
    category: 'aquatic',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 20, -5],
        boxes: [
          { origin: [-4, -3, -5], size: [8, 5, 5], uv: [0, 1] },
          { origin: [-4, -6, -1], size: [8, 3, 0], uv: [3, 37] },
          { origin: [-7, -3, -1], size: [3, 7, 0], uv: [0, 40] },
          { origin: [4, -3, -1], size: [3, 7, 0], uv: [11, 40] },
        ],
      },
      { name: 'body', pivot: [0, 20, 0], boxes: [{ origin: [-4, -2, -5], size: [8, 4, 10], uv: [0, 11] }] },
      { name: 'tail', pivot: [0, 20, 5], boxes: [{ origin: [0, -2, 0], size: [0, 5, 12], uv: [2, 19] }] },
      { name: 'right_front_leg', pivot: [-4, 21, -3], boxes: [{ origin: [-1, 0, 0], size: [3, 5, 0], uv: [2, 13] }] },
      { name: 'left_front_leg', pivot: [4, 21, -3], boxes: [{ origin: [-2, 0, 0], size: [3, 5, 0], uv: [2, 13] }] },
      { name: 'right_hind_leg', pivot: [-4, 21, 3], boxes: [{ origin: [-1, 0, 0], size: [3, 5, 0], uv: [2, 13] }] },
      { name: 'left_hind_leg', pivot: [4, 21, 3], boxes: [{ origin: [-2, 0, 0], size: [3, 5, 0], uv: [2, 13] }] },
    ],
  },
  {
    id: 'dolphin',
    label: 'Dolphin',
    category: 'aquatic',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'head', pivot: [0, 20, -3], boxes: [{ origin: [-4, -3, -3], size: [8, 7, 6], uv: [0, 0] }, { origin: [-1, 2, -7], size: [2, 2, 4], uv: [0, 13] }] },
      { name: 'body', pivot: [0, 24, -3], boxes: [{ origin: [-4, -7, 0], size: [8, 7, 13], uv: [22, 0] }] },
      { name: 'back_fin', pivot: [0, 17, 3], rot: [1.05, 0, 0], boxes: [{ origin: [-0.5, 0, 0], size: [1, 4, 5], uv: [51, 0] }] },
      { name: 'tail', pivot: [0, 21.5, 11], boxes: [{ origin: [-2, -2.5, -1], size: [4, 5, 11], uv: [0, 19] }, { origin: [-5, -0.5, 8], size: [10, 1, 6], uv: [19, 20] }] },
      { name: 'left_fin', pivot: [3, 22, -1], rot: [1.05, 0, 2.1], boxes: [{ origin: [0, -4, -1.5], size: [1, 4, 7], uv: [48, 20] }] },
      { name: 'right_fin', pivot: [-3, 22, -1], rot: [1.05, 0, -2.1], boxes: [{ origin: [-1, -4, -1.5], size: [1, 4, 7], uv: [48, 20] }] },
    ],
  },
  {
    id: 'cod',
    label: 'Cod',
    category: 'aquatic',
    texWidth: 32,
    texHeight: 32,
    parts: [
      { name: 'body', pivot: [0, 22, 0], boxes: [{ origin: [-1, -2, 0], size: [2, 4, 7], uv: [0, 0] }] },
      { name: 'head', pivot: [0, 22, 0], boxes: [{ origin: [-1, -2, -3], size: [2, 4, 3], uv: [11, 0] }] },
      { name: 'nose', pivot: [0, 22, -3], boxes: [{ origin: [-1, -2, -1], size: [2, 3, 1], uv: [0, 0] }] },
      { name: 'top_fin', pivot: [0, 20, 0], boxes: [{ origin: [0, -1, -1], size: [0, 1, 6], uv: [20, -6] }] },
      { name: 'tail_fin', pivot: [0, 22, 7], boxes: [{ origin: [0, -2, 0], size: [0, 4, 4], uv: [22, 3] }] },
    ],
  },
  {
    id: 'salmon',
    label: 'Salmon',
    category: 'aquatic',
    texWidth: 32,
    texHeight: 32,
    parts: [
      { name: 'head', pivot: [0, 20, -7.2], boxes: [{ origin: [-1, -2.5, -3], size: [2, 4, 3], uv: [22, 0] }] },
      { name: 'body_front', pivot: [0, 20, -7.2], boxes: [{ origin: [-1.5, -2.5, 0], size: [3, 5, 8], uv: [0, 0] }] },
      { name: 'body_back', pivot: [0, 20, 0.8], boxes: [{ origin: [-1.5, -2.5, 0], size: [3, 5, 8], uv: [0, 13] }] },
      { name: 'back_fin', pivot: [0, 20, 8.8], boxes: [{ origin: [0, -2.5, 0], size: [0, 5, 6], uv: [20, 10] }] },
      { name: 'top_back_fin', pivot: [0, 15.5, 1.8], boxes: [{ origin: [0, 0, -1], size: [0, 2, 4], uv: [0, 2] }] },
    ],
  },
  {
    id: 'pufferfish',
    label: 'Pufferfish (Puffed / Mid / Small)',
    category: 'aquatic',
    texWidth: 32,
    texHeight: 32,
    parts: [
      { name: 'body', pivot: [0, 20, 0], boxes: [{ origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] }] },
      { name: 'right_fin', pivot: [-4, 16, -2], boxes: [{ origin: [-2, 0, -1], size: [2, 1, 2], uv: [24, 0] }] },
      { name: 'left_fin', pivot: [4, 16, -2], boxes: [{ origin: [0, 0, -1], size: [2, 1, 2], uv: [24, 3] }] },
    ],
  },
  {
    id: 'tropical_fish',
    label: 'Tropical Fish',
    category: 'aquatic',
    texWidth: 32,
    texHeight: 32,
    parts: [
      { name: 'body', pivot: [0, 22, 0], boxes: [{ origin: [-1, -1.5, -3], size: [2, 3, 6], uv: [0, 0] }] },
      { name: 'tail', pivot: [0, 22, 3], boxes: [{ origin: [0, -1.5, 0], size: [0, 3, 4], uv: [24, -4] }] },
      { name: 'top_fin', pivot: [0, 20.5, -3], boxes: [{ origin: [0, -4, 0], size: [0, 4, 6], uv: [10, -6] }] },
    ],
  },
  {
    id: 'tadpole',
    label: 'Tadpole',
    category: 'aquatic',
    texWidth: 16,
    texHeight: 16,
    parts: [
      { name: 'body', pivot: [0, 22, 0], boxes: [{ origin: [-1.5, -1, -1.5], size: [3, 2, 3], uv: [0, 0] }] },
      { name: 'tail', pivot: [0, 22, 1.5], boxes: [{ origin: [0, -1, 0], size: [0, 2, 7], uv: [0, 0] }] },
    ],
  },

  // ================= BOSSES (2) =================
  {
    id: 'ender_dragon',
    label: 'Ender Dragon',
    category: 'boss',
    texWidth: 256,
    texHeight: 256,
    parts: [
      {
        name: 'head',
        pivot: [0, 18, -28],
        boxes: [
          { origin: [-8, -8, -10], size: [16, 16, 16], uv: [112, 30] },
          { origin: [-6, -1, -24], size: [12, 5, 16], uv: [176, 44] },
          { origin: [-6, 4, -22], size: [12, 4, 16], uv: [176, 65] },
        ],
      },
      { name: 'neck', pivot: [0, 18, -16], boxes: [{ origin: [-5, -5, -12], size: [10, 10, 16], uv: [192, 104] }] },
      { name: 'body', pivot: [0, 16, 8], boxes: [{ origin: [-12, -12, -16], size: [24, 24, 64], uv: [0, 0] }] },
      {
        name: 'left_wing',
        pivot: [12, 5, 2],
        rot: [0, 0, -0.25],
        boxes: [
          { origin: [0, -4, -4], size: [56, 8, 8], uv: [112, 88] },
          { origin: [0, 0, 2], size: [56, 0, 56], uv: [-56, 88] },
        ],
      },
      {
        name: 'right_wing',
        pivot: [-12, 5, 2],
        rot: [0, 0, 0.25],
        boxes: [
          { origin: [-56, -4, -4], size: [56, 8, 8], uv: [112, 88], mirror: true },
          { origin: [-56, 0, 2], size: [56, 0, 56], uv: [-56, 88], mirror: true },
        ],
      },
      { name: 'tail', pivot: [0, 16, 56], boxes: [{ origin: [-5, -5, 0], size: [10, 10, 28], uv: [192, 104] }] },
    ],
  },
  {
    id: 'wither',
    label: 'Wither',
    category: 'boss',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'center_head', pivot: [0, 0, 0], boxes: [{ origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0] }] },
      { name: 'right_head', pivot: [-10, 4, 0], boxes: [{ origin: [-3, -3, -3], size: [6, 6, 6], uv: [32, 0] }] },
      { name: 'left_head', pivot: [10, 4, 0], boxes: [{ origin: [-3, -3, -3], size: [6, 6, 6], uv: [32, 0] }] },
      { name: 'shoulders', pivot: [0, 4, 0], boxes: [{ origin: [-10, -1.5, -1.5], size: [20, 3, 3], uv: [0, 16] }] },
      {
        name: 'ribcage',
        pivot: [0, 5, 0],
        boxes: [
          { origin: [-1.5, 0, -1.5], size: [3, 10, 3], uv: [0, 22] },
          { origin: [-4, 1.5, -1.5], size: [11, 2, 2], uv: [24, 22] },
          { origin: [-4, 4, -1.5], size: [11, 2, 2], uv: [24, 22] },
          { origin: [-4, 6.5, -1.5], size: [11, 2, 2], uv: [24, 22] },
        ],
      },
      { name: 'tail', pivot: [0, 15, 0], rot: [0.35, 0, 0], boxes: [{ origin: [-1.5, 0, -1.5], size: [3, 6, 3], uv: [12, 22] }] },
    ],
  },

  // ================= BLOCK ENTITIES & VEHICLES (15) =================
  {
    id: 'chest',
    label: 'Single Chest',
    category: 'block_entity',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'base', pivot: [0, 14, 0], boxes: [{ origin: [-7, 0, -7], size: [14, 10, 14], uv: [0, 19] }] },
      { name: 'lid', pivot: [0, 14, 0], boxes: [{ origin: [-7, -5, -7], size: [14, 5, 14], uv: [0, 0] }] },
      { name: 'latch', pivot: [0, 14, 0], boxes: [{ origin: [-1, -2, -8], size: [2, 4, 1], uv: [0, 0] }] },
    ],
  },
  {
    id: 'double_chest',
    label: 'Double Chest',
    category: 'block_entity',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'base_left', pivot: [-7.5, 14, 0], boxes: [{ origin: [-7.5, 0, -7], size: [15, 10, 14], uv: [0, 19] }] },
      { name: 'lid_left', pivot: [-7.5, 14, 0], boxes: [{ origin: [-7.5, -5, -7], size: [15, 5, 14], uv: [0, 0] }] },
      { name: 'base_right', pivot: [7.5, 14, 0], boxes: [{ origin: [-7.5, 0, -7], size: [15, 10, 14], uv: [0, 19] }] },
      { name: 'lid_right', pivot: [7.5, 14, 0], boxes: [{ origin: [-7.5, -5, -7], size: [15, 5, 14], uv: [0, 0] }] },
      { name: 'latch', pivot: [0, 14, 0], boxes: [{ origin: [-1, -2, -8], size: [2, 4, 1], uv: [0, 0] }] },
    ],
  },
  {
    id: 'ender_chest',
    label: 'Ender Chest',
    category: 'block_entity',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'base', pivot: [0, 14, 0], boxes: [{ origin: [-7, 0, -7], size: [14, 10, 14], uv: [0, 19] }] },
      { name: 'lid', pivot: [0, 14, 0], boxes: [{ origin: [-7, -5, -7], size: [14, 5, 14], uv: [0, 0] }] },
      { name: 'latch', pivot: [0, 14, 0], boxes: [{ origin: [-1, -2, -8], size: [2, 4, 1], uv: [0, 0] }] },
    ],
  },
  {
    id: 'bed',
    label: 'Bed',
    category: 'block_entity',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'head_board', pivot: [0, 18, -8], boxes: [{ origin: [-8, -3, -8], size: [16, 6, 16], uv: [0, 0] }] },
      { name: 'foot_board', pivot: [0, 18, 8], boxes: [{ origin: [-8, -3, -8], size: [16, 6, 16], uv: [0, 22] }] },
      { name: 'leg0', pivot: [-6.5, 21, -14.5], boxes: [{ origin: [-1.5, 0, -1.5], size: [3, 3, 3], uv: [50, 0] }] },
      { name: 'leg1', pivot: [6.5, 21, -14.5], boxes: [{ origin: [-1.5, 0, -1.5], size: [3, 3, 3], uv: [50, 6] }] },
      { name: 'leg2', pivot: [-6.5, 21, 14.5], boxes: [{ origin: [-1.5, 0, -1.5], size: [3, 3, 3], uv: [50, 12] }] },
      { name: 'leg3', pivot: [6.5, 21, 14.5], boxes: [{ origin: [-1.5, 0, -1.5], size: [3, 3, 3], uv: [50, 18] }] },
    ],
  },
  {
    id: 'boat',
    label: 'Boat / Chest Boat',
    category: 'block_entity',
    texWidth: 128,
    texHeight: 64,
    parts: [
      { name: 'bottom', pivot: [0, 22, 0], boxes: [{ origin: [-14, -9, -3], size: [28, 16, 3], uv: [0, 0] }], rot: [Math.PI / 2, 0, 0] },
      { name: 'back', pivot: [-14, 18, 0], boxes: [{ origin: [-1, -4, -8], size: [2, 6, 16], uv: [0, 19] }] },
      { name: 'front', pivot: [14, 18, 0], boxes: [{ origin: [-1, -4, -8], size: [2, 6, 16], uv: [0, 27] }] },
      { name: 'right', pivot: [0, 18, -9], boxes: [{ origin: [-14, -4, -1], size: [28, 6, 2], uv: [0, 35] }] },
      { name: 'left', pivot: [0, 18, 9], boxes: [{ origin: [-14, -4, -1], size: [28, 6, 2], uv: [0, 43] }] },
    ],
  },
  {
    id: 'minecart',
    label: 'Minecart',
    category: 'block_entity',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'bottom', pivot: [0, 20, 0], rot: [Math.PI / 2, 0, 0], boxes: [{ origin: [-10, -8, -1], size: [20, 16, 2], uv: [0, 10] }] },
      { name: 'back', pivot: [-9, 16, 0], boxes: [{ origin: [-1, -4, -7], size: [2, 8, 14], uv: [0, 0] }] },
      { name: 'front', pivot: [9, 16, 0], boxes: [{ origin: [-1, -4, -7], size: [2, 8, 14], uv: [0, 0] }] },
      { name: 'left', pivot: [0, 16, -7], boxes: [{ origin: [-10, -4, -1], size: [20, 8, 2], uv: [0, 0] }] },
      { name: 'right', pivot: [0, 16, 7], boxes: [{ origin: [-10, -4, -1], size: [20, 8, 2], uv: [0, 0] }] },
    ],
  },
  {
    id: 'sign',
    label: 'Sign / Hanging Sign',
    category: 'block_entity',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'board', pivot: [0, 8, 0], boxes: [{ origin: [-12, -14, -1], size: [24, 12, 2], uv: [0, 0] }] },
      { name: 'stick', pivot: [0, 8, 0], boxes: [{ origin: [-1, -2, -1], size: [2, 14, 2], uv: [0, 14] }] },
    ],
  },
  {
    id: 'banner',
    label: 'Banner',
    category: 'block_entity',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'flag', pivot: [0, -10, 0], boxes: [{ origin: [-10, 0, -2], size: [20, 40, 1], uv: [0, 0] }] },
      { name: 'pole', pivot: [0, -12, 0], boxes: [{ origin: [-1, 0, -1], size: [2, 42, 2], uv: [44, 0] }] },
      { name: 'bar', pivot: [0, -12, 0], boxes: [{ origin: [-10, -1, -1], size: [20, 2, 2], uv: [0, 42] }] },
    ],
  },
  {
    id: 'bell',
    label: 'Bell',
    category: 'block_entity',
    texWidth: 32,
    texHeight: 32,
    parts: [
      { name: 'bell_body', pivot: [0, 10, 0], boxes: [{ origin: [-3, -6, -3], size: [6, 7, 6], uv: [0, 0] }] },
      { name: 'bell_base', pivot: [0, 10, 0], boxes: [{ origin: [-4, 1, -4], size: [8, 2, 8], uv: [0, 13] }] },
    ],
  },
  {
    id: 'conduit',
    label: 'Conduit',
    category: 'block_entity',
    texWidth: 32,
    texHeight: 16,
    parts: [
      { name: 'shell', pivot: [0, 16, 0], boxes: [{ origin: [-3, -3, -3], size: [6, 6, 6], uv: [0, 0] }] },
    ],
  },
  {
    id: 'decorated_pot',
    label: 'Decorated Pot',
    category: 'block_entity',
    texWidth: 32,
    texHeight: 32,
    parts: [
      { name: 'body', pivot: [0, 16, 0], boxes: [{ origin: [-7, -8, -7], size: [14, 16, 14], uv: [0, 0] }] },
      { name: 'neck', pivot: [0, 6, 0], boxes: [{ origin: [-3, -2, -3], size: [6, 3, 6], uv: [0, 0] }] },
      { name: 'top', pivot: [0, 3, 0], boxes: [{ origin: [-4, -1, -4], size: [8, 3, 8], uv: [0, 0] }] },
    ],
  },
  {
    id: 'shield',
    label: 'Shield',
    category: 'block_entity',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'plate', pivot: [0, 12, 0], boxes: [{ origin: [-6, -11, -2], size: [12, 22, 1], uv: [0, 0] }] },
      { name: 'handle', pivot: [0, 12, 0], boxes: [{ origin: [-1, -3, -1], size: [2, 6, 6], uv: [26, 0] }] },
    ],
  },
  {
    id: 'trident',
    label: 'Trident',
    category: 'block_entity',
    texWidth: 32,
    texHeight: 32,
    parts: [
      { name: 'pole', pivot: [0, 12, 0], boxes: [{ origin: [-0.5, -14, -0.5], size: [1, 31, 1], uv: [0, 6] }] },
      { name: 'base', pivot: [0, -2, 0], boxes: [{ origin: [-1.5, -2, -0.5], size: [3, 2, 1], uv: [4, 0] }] },
      { name: 'left_spike', pivot: [1.5, -2, 0], boxes: [{ origin: [0, -6, -0.5], size: [1, 4, 1], uv: [4, 3] }] },
      { name: 'middle_spike', pivot: [0, -2, 0], boxes: [{ origin: [-0.5, -7, -0.5], size: [1, 5, 1], uv: [0, 0] }] },
      { name: 'right_spike', pivot: [-1.5, -2, 0], boxes: [{ origin: [-1, -6, -0.5], size: [1, 4, 1], uv: [4, 3], mirror: true }] },
    ],
  },
  {
    id: 'elytra',
    label: 'Elytra',
    category: 'block_entity',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'left_wing', pivot: [5, 0, 0], rot: [0.26, 0, -0.26], boxes: [{ origin: [-10, 0, 0], size: [10, 20, 2], uv: [22, 0] }] },
      { name: 'right_wing', pivot: [-5, 0, 0], rot: [0.26, 0, 0.26], boxes: [{ origin: [0, 0, 0], size: [10, 20, 2], uv: [22, 0], mirror: true }] },
    ],
  },
  {
    id: 'generic_box',
    label: 'Generic Box (Full UV)',
    category: 'block_entity',
    texWidth: 16,
    texHeight: 16,
    parts: [],
  },
];

/**
 * Automatically selects the best parametric vanilla entity rig from texture path + dimensions.
 */
export function detectEntityRig(texturePath: string, texW: number, texH: number): EntityRigId {
  const lower = texturePath.toLowerCase();
  const isModernSquare = texH >= texW;

  // Bosses
  if (lower.includes('enderdragon') || lower.includes('ender_dragon') || lower.includes('/dragon/')) {
    return 'ender_dragon';
  }
  if (lower.includes('/wither/') && !lower.includes('skeleton')) return 'wither';

  // Block Entities & Vehicles
  if (lower.includes('elytra')) return 'elytra';
  if (lower.includes('trident')) return 'trident';
  if (lower.includes('shield_base') || lower.includes('/shield')) return 'shield';
  if (lower.includes('decorated_pot')) return 'decorated_pot';
  if (lower.includes('conduit')) return 'conduit';
  if (lower.includes('/bell/')) return 'bell';
  if (lower.includes('/banner')) return 'banner';
  if (lower.includes('/signs/') || lower.includes('/sign')) return 'sign';
  if (lower.includes('minecart')) return 'minecart';
  if (lower.includes('/boat/') || lower.includes('chest_boat') || lower.includes('/raft/')) return 'boat';
  if (lower.includes('/bed/')) return 'bed';
  if (lower.includes('/chest/')) {
    if (lower.includes('ender')) return 'ender_chest';
    if (lower.includes('left') || lower.includes('right') || lower.includes('double')) return 'double_chest';
    return 'chest';
  }
  if (lower.includes('armor_stand')) return 'armor_stand';

  // Aquatic
  if (lower.includes('axolotl')) return 'axolotl';
  if (lower.includes('dolphin')) return 'dolphin';
  if (lower.includes('tadpole')) return 'tadpole';
  if (lower.includes('pufferfish')) return 'pufferfish';
  if (lower.includes('tropical')) return 'tropical_fish';
  if (lower.includes('/fish/salmon') || lower.includes('salmon')) return 'salmon';
  if (lower.includes('/fish/cod') || lower.includes('/cod.')) return 'cod';
  if (lower.includes('squid')) return 'squid';

  // Hostile & Neutral
  if (lower.includes('/creeper/')) return 'creeper';
  if (lower.includes('/spider/')) return 'spider';
  if (lower.includes('/enderman/')) return 'enderman';
  if (lower.includes('/slime/')) return 'slime';
  if (lower.includes('/blaze')) return 'blaze';
  if (lower.includes('/breeze')) return 'breeze';
  if (lower.includes('/phantom')) return 'phantom';
  if (lower.includes('silverfish') || lower.includes('endermite')) return 'silverfish';
  if (lower.includes('shulker')) return 'shulker';
  if (lower.includes('guardian')) return 'guardian';
  if (lower.includes('ravager')) return 'ravager';
  if (lower.includes('creaking')) return 'creaking';
  if (lower.includes('warden')) return 'warden';
  if (lower.includes('iron_golem')) return 'iron_golem';
  if (lower.includes('snow_golem') || lower.includes('snowman')) return 'snow_golem';
  if (lower.includes('hoglin') || lower.includes('zoglin')) return 'hoglin';

  // Passive & Farm
  if (lower.includes('/cow/') || lower.includes('mooshroom')) {
    return isModernSquare && texW >= 64 ? 'cow_64' : 'cow_32';
  }
  if (lower.includes('/pig/') && !lower.includes('piglin')) return 'pig';
  if (lower.includes('/sheep/')) return 'sheep';
  if (lower.includes('/chicken/')) return 'chicken';
  if (lower.includes('/horse/') || lower.includes('donkey') || lower.includes('mule')) return 'horse';
  if (lower.includes('/rabbit/')) return 'rabbit';
  if (lower.includes('/cat/') || lower.includes('ocelot')) return 'cat';
  if (lower.includes('/wolf/')) return 'wolf';
  if (lower.includes('/fox/')) return 'fox';
  if (lower.includes('/panda/')) return 'panda';
  if (lower.includes('polarbear') || lower.includes('polar_bear')) return 'polar_bear';
  if (lower.includes('/goat/')) return 'goat';
  if (lower.includes('/frog/')) return 'frog';
  if (lower.includes('/camel/')) return 'camel';
  if (lower.includes('/sniffer/')) return 'sniffer';
  if (lower.includes('armadillo')) return 'armadillo';
  if (lower.includes('strider')) return 'strider';
  if (lower.includes('/turtle/')) return 'turtle';
  if (lower.includes('/bee/')) return 'bee';
  if (lower.includes('/parrot/')) return 'parrot';
  if (lower.includes('/bat')) return 'bat';
  if (lower.includes('allay') || lower.includes('/vex/')) return 'allay';
  if (lower.includes('llama')) return 'llama';
  if (lower.includes('ghast')) return 'ghast';

  // Humanoid & Players
  if (lower.includes('/piglin/')) return 'piglin';
  if (lower.includes('/skeleton/') && !lower.includes('horse')) return 'skeleton';
  if (lower.includes('/illager/') || lower.includes('pillager') || lower.includes('vindicator') || lower.includes('evoker') || lower.includes('witch')) {
    return 'illager';
  }
  if (lower.includes('/villager/') || lower.includes('/wandering_trader')) return 'villager';
  if (lower.includes('/zombie/') || lower.includes('/husk') || lower.includes('/drowned')) return 'zombie';
  if (lower.includes('/player/slim/') || lower.includes('/alex')) return 'humanoid_slim';
  if (lower.includes('/player/') || lower.includes('/steve')) {
    return isModernSquare ? 'humanoid_64' : 'humanoid_32';
  }

  return 'generic_box';
}

/**
 * Converts a quad defined in Minecraft Java coordinates `(x, y_down, z_back)` into Three.js
 * coordinates `(x, -y, -z) / 16` with exact Box-UV mapping `[u1, v1, u2, v2]` and pixel-edge clamping.
 */
function pushJavaQuad(
  positions: number[],
  uvs: number[],
  indices: number[],
  cornersJava: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]],
  u1: number,
  v1: number,
  u2: number,
  v2: number,
  texW: number,
  texH: number,
  mirror: boolean
): void {
  const base = positions.length / 3;
  for (const [x, y, z] of cornersJava) {
    positions.push(x / 16, -y / 16, -z / 16);
  }
  const epsU = 0.001 / Math.max(1, texW);
  const epsV = 0.001 / Math.max(1, texH);
  const clamp01 = (val: number) => Math.max(0, Math.min(1, val));

  const rawU1 = (mirror ? u2 : u1) / texW;
  const rawU2 = (mirror ? u1 : u2) / texW;
  const tu1 = clamp01(rawU1 + (rawU2 >= rawU1 ? epsU : -epsU));
  const tu2 = clamp01(rawU2 + (rawU2 >= rawU1 ? -epsU : epsU));

  const rawV1 = 1 - v1 / texH;
  const rawV2 = 1 - v2 / texH;
  const tv1 = clamp01(rawV1 + (rawV2 <= rawV1 ? -epsV : epsV));
  const tv2 = clamp01(rawV2 + (rawV2 <= rawV1 ? epsV : -epsV));

  // Corners ordered [BL, BR, TR, TL] when looking at the face from outside
  uvs.push(tu1, tv2, tu2, tv2, tu2, tv1, tu1, tv1);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * Reusable Mojang Box-UV geometry builder (`+X/-X/+Y/-Y/+Z/-Z` faces).
 * Automatically scales UVs proportionally for HD textures (128x128, 256x256, 512x512).
 */
export function createMinecraftBox(
  w: number,
  h: number,
  d: number,
  u: number,
  v: number,
  texW: number,
  texH: number,
  options?: {
    origin?: [number, number, number];
    inflate?: number;
    mirror?: boolean;
  }
): THREE.BufferGeometry {
  const inf = options?.inflate ?? 0;
  const origin = options?.origin ?? [-w / 2, -h / 2, -d / 2];
  const mirror = Boolean(options?.mirror);

  const x0 = origin[0] - inf;
  const y0 = origin[1] - inf;
  const z0 = origin[2] - inf;
  const x1 = origin[0] + w + inf;
  const y1 = origin[1] + h + inf;
  const z1 = origin[2] + d + inf;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Front face (+Z in Three.js)
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]],
    u + d, v + d, u + d + w, v + d + h,
    texW, texH, mirror
  );

  // Back face (-Z in Three.js)
  pushJavaQuad(
    positions, uvs, indices,
    [[x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [x1, y0, z1]],
    u + d + w + d, v + d, u + d + w + d + w, v + d + h,
    texW, texH, mirror
  );

  // Right face (-X in Three.js)
  const rU = mirror ? u + d + w : u;
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1]],
    rU, v + d, rU + d, v + d + h,
    texW, texH, mirror
  );

  // Left face (+X in Three.js)
  const lU = mirror ? u : u + d + w;
  pushJavaQuad(
    positions, uvs, indices,
    [[x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0]],
    lU, v + d, lU + d, v + d + h,
    texW, texH, mirror
  );

  // Top face (+Y in Three.js)
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    u + d, v, u + d + w, v + d,
    texW, texH, mirror
  );

  // Bottom face (-Y in Three.js)
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
    u + d + w, v + d, u + d + w + w, v,
    texW, texH, mirror
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a centered, scaled 3D Minecraft entity rig using the real user-loaded `THREE.CanvasTexture`.
 * Contains zero hardcoded textures or pixels.
 */
export function buildEntityRigGroup(
  rigId: EntityRigId,
  texture: THREE.CanvasTexture,
  texW: number,
  texH: number
): {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const def = ENTITY_RIGS.find((r) => r.id === rigId);
  if (!def || def.id === 'generic_box') {
    const geo = new THREE.BoxGeometry(1.2, 1.2, 1.2);
    const mat = new THREE.MeshLambertMaterial({ map: texture, transparent: true, alphaTest: 0.05 });
    geometries.push(geo);
    materials.push(mat);
    group.add(new THREE.Mesh(geo, mat));
    return { group, geometries, materials };
  }

  // Scale UV pixel space proportionally if user created a higher-res HD pack (e.g. 128x128, 256x256, 512x512)
  const scaleFactor = Math.max(1, texW / def.texWidth);
  const effectiveTexW = def.texWidth * scaleFactor;
  const effectiveTexH = def.texHeight * scaleFactor;
  const uvW = def.texWidth * (texW / effectiveTexW);
  const uvH = def.texHeight * (texH / effectiveTexH);

  const solidMat = new THREE.MeshLambertMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.1,
    side: THREE.DoubleSide,
  });
  materials.push(solidMat);

  let translucentMat: THREE.MeshLambertMaterial | null = null;

  const rigRoot = new THREE.Group();
  for (const part of def.parts) {
    const partGroup = new THREE.Group();
    partGroup.name = part.name;
    partGroup.position.set(part.pivot[0] / 16, -part.pivot[1] / 16, -part.pivot[2] / 16);

    if (part.rot) {
      partGroup.rotation.order = 'ZYX';
      partGroup.rotation.set(part.rot[0], -part.rot[1], -part.rot[2]);
    }

    let mat = solidMat;
    if (part.translucent) {
      if (!translucentMat) {
        translucentMat = new THREE.MeshLambertMaterial({
          map: texture,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
        });
        materials.push(translucentMat);
      }
      mat = translucentMat;
    }

    for (const box of part.boxes) {
      const geo = createMinecraftBox(
        box.size[0],
        box.size[1],
        box.size[2],
        box.uv[0],
        box.uv[1],
        uvW,
        uvH,
        {
          origin: box.origin,
          inflate: box.inflate,
          mirror: box.mirror,
        }
      );
      geometries.push(geo);
      partGroup.add(new THREE.Mesh(geo, mat));
    }
    rigRoot.add(partGroup);
  }

  const bounds = new THREE.Box3().setFromObject(rigRoot);
  if (!bounds.isEmpty()) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bounds.getSize(size);
    bounds.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.1);
    const normScale = 1.85 / maxDim;
    rigRoot.scale.setScalar(normScale);
    rigRoot.position.set(-center.x * normScale, -center.y * normScale, -center.z * normScale);
  }

  group.add(rigRoot);
  return { group, geometries, materials };
}
