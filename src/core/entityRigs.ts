import * as THREE from 'three';

export type EntityRigId =
  | 'cow_64'
  | 'cow_32'
  | 'pig'
  | 'sheep'
  | 'creeper'
  | 'humanoid_64'
  | 'humanoid_32'
  | 'skeleton'
  | 'villager'
  | 'chicken'
  | 'spider'
  | 'enderman'
  | 'wolf'
  | 'slime'
  | 'iron_golem'
  | 'chest'
  | 'generic_box';

/**
 * Box definition expressed directly in Minecraft Java `ModelPart` coordinates:
 * - X increases toward mob's left
 * - Y increases DOWNWARD (24 = ground)
 * - Z increases BACKWARD (-Z = front/face)
 */
interface JavaBoxDef {
  /** Box offset relative to part pivot (Minecraft Java pixels) */
  origin: [number, number, number];
  /** Box size [width, height, depth] in pixels */
  size: [number, number, number];
  /** Box-UV top-left offset [u, v] in texture pixels */
  uv: [number, number];
  inflate?: number;
  mirror?: boolean;
}

interface JavaPartDef {
  name: string;
  pivot: [number, number, number];
  /** Rotation in radians (Java `PartPose.offsetAndRotation`) */
  rot?: [number, number, number];
  boxes: JavaBoxDef[];
  translucent?: boolean;
}

export interface EntityRigDefinition {
  id: EntityRigId;
  label: string;
  texWidth: number;
  texHeight: number;
  parts: JavaPartDef[];
}

export const ENTITY_RIGS: EntityRigDefinition[] = [
  {
    id: 'cow_64',
    label: 'Cow (64×64 Modern)',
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
    label: 'Sheep',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'head', pivot: [0, 6, -8], boxes: [{ origin: [-3, -4, -6], size: [6, 6, 8], uv: [0, 0] }] },
      {
        name: 'body',
        pivot: [0, 5, 2],
        rot: [Math.PI / 2, 0, 0],
        boxes: [{ origin: [-4, -10, -7], size: [8, 16, 6], uv: [28, 8] }],
      },
      { name: 'right_hind_leg', pivot: [-3, 12, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_hind_leg', pivot: [3, 12, 7], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'right_front_leg', pivot: [-3, 12, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_front_leg', pivot: [3, 12, -5], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
    ],
  },
  {
    id: 'creeper',
    label: 'Creeper',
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
    id: 'humanoid_64',
    label: 'Humanoid / Player (64×64)',
    texWidth: 64,
    texHeight: 64,
    parts: [
      {
        name: 'head',
        pivot: [0, 0, 0],
        boxes: [
          { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] },
          { origin: [-4, -8, -4], size: [8, 8, 8], uv: [32, 0], inflate: 0.5 },
        ],
      },
      { name: 'body', pivot: [0, 0, 0], boxes: [{ origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16] }] },
      { name: 'right_arm', pivot: [-5, 2, 0], boxes: [{ origin: [-3, -2, -2], size: [4, 12, 4], uv: [40, 16] }] },
      { name: 'left_arm', pivot: [5, 2, 0], boxes: [{ origin: [-1, -2, -2], size: [4, 12, 4], uv: [32, 48] }] },
      { name: 'right_leg', pivot: [-1.9, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_leg', pivot: [1.9, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [16, 48] }] },
    ],
  },
  {
    id: 'humanoid_32',
    label: 'Humanoid (64×32 Legacy)',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'head', pivot: [0, 0, 0], boxes: [{ origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0] }] },
      { name: 'body', pivot: [0, 0, 0], boxes: [{ origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16] }] },
      { name: 'right_arm', pivot: [-5, 2, 0], boxes: [{ origin: [-3, -2, -2], size: [4, 12, 4], uv: [40, 16] }] },
      { name: 'left_arm', pivot: [5, 2, 0], boxes: [{ origin: [-1, -2, -2], size: [4, 12, 4], uv: [40, 16], mirror: true }] },
      { name: 'right_leg', pivot: [-1.9, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
      { name: 'left_leg', pivot: [1.9, 12, 0], boxes: [{ origin: [-2, 0, -2], size: [4, 12, 4], uv: [0, 16], mirror: true }] },
    ],
  },
  {
    id: 'skeleton',
    label: 'Skeleton',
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
    id: 'villager',
    label: 'Villager / Illager',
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
    id: 'chicken',
    label: 'Chicken',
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
    id: 'spider',
    label: 'Spider',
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
    id: 'wolf',
    label: 'Wolf',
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
      {
        name: 'upper_body',
        pivot: [-1, 14, -3],
        rot: [Math.PI / 2, 0, 0],
        boxes: [{ origin: [-3, -3, -3], size: [8, 6, 7], uv: [21, 0] }],
      },
      {
        name: 'body',
        pivot: [0, 14, 2],
        rot: [Math.PI / 2, 0, 0],
        boxes: [{ origin: [-3, -2, -3], size: [6, 9, 6], uv: [18, 14] }],
      },
      { name: 'right_hind_leg', pivot: [-2.5, 16, 7], boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [0, 18] }] },
      { name: 'left_hind_leg', pivot: [0.5, 16, 7], boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [0, 18] }] },
      { name: 'right_front_leg', pivot: [-2.5, 16, -4], boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [0, 18] }] },
      { name: 'left_front_leg', pivot: [0.5, 16, -4], boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [0, 18] }] },
      {
        name: 'tail',
        pivot: [-1, 12, 8],
        rot: [0.6, 0, 0],
        boxes: [{ origin: [0, 0, -1], size: [2, 8, 2], uv: [9, 18] }],
      },
    ],
  },
  {
    id: 'slime',
    label: 'Slime / Magma Cube',
    texWidth: 64,
    texHeight: 32,
    parts: [
      { name: 'inner', pivot: [0, 20, 0], boxes: [{ origin: [-3, -3, -3], size: [6, 6, 6], uv: [0, 16] }] },
      { name: 'outer', pivot: [0, 20, 0], translucent: true, boxes: [{ origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0] }] },
    ],
  },
  {
    id: 'iron_golem',
    label: 'Iron Golem',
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
    id: 'chest',
    label: 'Chest',
    texWidth: 64,
    texHeight: 64,
    parts: [
      { name: 'base', pivot: [0, 14, 0], boxes: [{ origin: [-7, 0, -7], size: [14, 10, 14], uv: [0, 19] }] },
      { name: 'lid', pivot: [0, 14, 0], boxes: [{ origin: [-7, -5, -7], size: [14, 5, 14], uv: [0, 0] }] },
      { name: 'latch', pivot: [0, 14, 0], boxes: [{ origin: [-1, -2, -8], size: [2, 4, 1], uv: [0, 0] }] },
    ],
  },
  {
    id: 'generic_box',
    label: 'Generic Box (Full UV)',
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

  if (lower.includes('/cow/') || lower.includes('mooshroom')) {
    return isModernSquare && texW >= 64 ? 'cow_64' : 'cow_32';
  }
  if (lower.includes('/pig/') && !lower.includes('piglin')) return 'pig';
  if (lower.includes('/sheep/')) return 'sheep';
  if (lower.includes('/creeper/')) return 'creeper';
  if (lower.includes('/skeleton/') && !lower.includes('horse')) return 'skeleton';
  if (lower.includes('/villager/') || lower.includes('/illager/') || lower.includes('/wandering_trader')) {
    return 'villager';
  }
  if (lower.includes('/chicken/')) return 'chicken';
  if (lower.includes('/spider/')) return 'spider';
  if (lower.includes('/enderman/')) return 'enderman';
  if (lower.includes('/wolf/')) return 'wolf';
  if (lower.includes('/slime/')) return 'slime';
  if (lower.includes('/iron_golem/')) return 'iron_golem';
  if (lower.includes('/chest/') && !lower.includes('left') && !lower.includes('right')) return 'chest';
  if (
    lower.includes('/player/') ||
    lower.includes('/zombie/') ||
    lower.includes('/piglin/') ||
    lower.includes('/steve') ||
    lower.includes('/alex') ||
    lower.includes('/husk') ||
    lower.includes('/drowned')
  ) {
    return isModernSquare ? 'humanoid_64' : 'humanoid_32';
  }

  return 'generic_box';
}

/**
 * Converts a quad defined in Minecraft Java coordinates `(x, y_down, z_back)` into Three.js
 * coordinates `(x, -y, -z) / 16` with exact Box-UV mapping `[u1, v1, u2, v2]`.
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
  const tu1 = (mirror ? u2 : u1) / texW;
  const tu2 = (mirror ? u1 : u2) / texW;
  const tv1 = 1 - v1 / texH;
  const tv2 = 1 - v2 / texH;

  // Corners ordered [BL, BR, TR, TL] when looking at the face from outside
  uvs.push(tu1, tv2, tu2, tv2, tu2, tv1, tu1, tv1);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function buildBoxUvGeometry(box: JavaBoxDef, texW: number, texH: number): THREE.BufferGeometry {
  const inf = box.inflate ?? 0;
  const [w, h, d] = box.size;
  const [u, v] = box.uv;
  const mirror = Boolean(box.mirror);

  const x0 = box.origin[0] - inf;
  const y0 = box.origin[1] - inf;
  const z0 = box.origin[2] - inf;
  const x1 = box.origin[0] + w + inf;
  const y1 = box.origin[1] + h + inf;
  const z1 = box.origin[2] + d + inf;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Remember conversion: Java (x, y_down, z_back) -> Three.js (x, -y, -z)
  // Front face (Java z = z0, Three.js +Z, viewer looks toward -Z): BL=(x0,y1,z0), BR=(x1,y1,z0), TR=(x1,y0,z0), TL=(x0,y0,z0)
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]],
    u + d, v + d, u + d + w, v + d + h,
    texW, texH, mirror
  );

  // Back face (Java z = z1, Three.js -Z): BL=(x1,y1,z1), BR=(x0,y1,z1), TR=(x0,y0,z1), TL=(x1,y0,z1)
  pushJavaQuad(
    positions, uvs, indices,
    [[x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [x1, y0, z1]],
    u + d + w + d, v + d, u + d + w + d + w, v + d + h,
    texW, texH, mirror
  );

  // Right face (Java x = x0, Three.js -X, mob's right / viewer's left)
  const rU = mirror ? u + d + w : u;
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1]],
    rU, v + d, rU + d, v + d + h,
    texW, texH, mirror
  );

  // Left face (Java x = x1, Three.js +X, mob's left / viewer's right)
  const lU = mirror ? u : u + d + w;
  pushJavaQuad(
    positions, uvs, indices,
    [[x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0]],
    lU, v + d, lU + d, v + d + h,
    texW, texH, mirror
  );

  // Top face (Java y = y0, Three.js +Y): front edge is z0 (BL/BR -> v+d), back edge is z1 (TL/TR -> v)
  pushJavaQuad(
    positions, uvs, indices,
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    u + d, v, u + d + w, v + d,
    texW, texH, mirror
  );

  // Bottom face (Java y = y1, Three.js -Y): front edge is z0 (TL/TR -> v+d), back edge is z1 (BL/BR -> v)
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

  // Scale UV pixel coordinates proportionally if user created a higher-res HD pack (e.g. 128x128 cow)
  const scaleFactor = Math.max(1, texW / def.texWidth);
  const effectiveTexW = def.texWidth * scaleFactor;
  const effectiveTexH = def.texHeight * scaleFactor;
  // Normalize UV space to def's canonical dimensions (texW / effectiveTexW = 1 when HD)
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
      // Java rotations converted by conjugation with (x, -y, -z): rx -> rx, ry -> -ry, rz -> -rz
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
      const geo = buildBoxUvGeometry(box, uvW, uvH);
      geometries.push(geo);
      partGroup.add(new THREE.Mesh(geo, mat));
    }
    rigRoot.add(partGroup);
  }

  // Fit and center the assembled rig inside the viewport comfortably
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
