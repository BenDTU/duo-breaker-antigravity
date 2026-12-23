// Exact Retroid Pocket Duo target displays:
// Top screen (16:9):    1920 x 1080 @ 120Hz
// Bottom screen (4:3):  1280 x 960  @ 120Hz
//
// Clean integer SD upscale profiles:
// - Top '360p': 640 x 360 -> exact 3x integer upscale to 1920 x 1080
// - Top '540p': 960 x 540 -> exact 2x integer upscale to 1920 x 1080
// - Bottom:     640 x 480 -> exact 2x integer upscale to 1280 x 960

export const RESOLUTION_PROFILES = {
  '360p': { id: '360p', width: 640, height: 360, scale: 3, label: '360p ×3' },
  '540p': { id: '540p', width: 960, height: 540, scale: 2, label: '540p ×2' },
};

export const BOTTOM_DECK_RES = {
  width: 640,
  height: 480,
  scale: 2,
  targetWidth: 1280,
  targetHeight: 960,
};

// Logical 3D Arena coordinate space (top-down X-Z plane, Y is up)
// X spans [-ARENA_HALF_W, +ARENA_HALF_W]
// Z spans [-ARENA_HALF_D, +ARENA_HALF_D] (negative Z is far/top wall, positive Z is paddle side)
export const ARENA = {
  width: 15.6,
  halfW: 7.8,
  depth: 11.4,
  topZ: -5.7,
  bottomZ: 5.7,
  paddleZ: 4.55,
  killZ: 6.35,
  wallThickness: 0.48,
  floorY: 0,
};

// Grid matches classic Arkanoid density tuned for 16:9 Wii diorama readability
export const GRID = {
  cols: 12,
  rows: 9,
  brickW: 1.18,
  brickH: 0.48,
  brickD: 0.62,
  gapX: 0.08,
  gapZ: 0.08,
  startZ: -4.65,
};

export const PADDLE = {
  baseWidth: 2.35,
  wideWidth: 3.45,
  slimWidth: 1.55,
  depth: 0.46,
  height: 0.38,
  controllerSpeed: 13.5, // units/sec for D-pad/stick full tilt
  touchSmoothRate: 28,   // snappy 1:1 feeling with micro-jitter filtering
  maxBounceAngle: 1.12,  // ~64 degrees max from vertical
  velocityInfluence: 0.14,
};

export const BALL = {
  radius: 0.23,
  baseSpeed: 8.6,
  maxSpeed: 13.2,
  minSpeed: 5.9,
  slowMultiplier: 0.68,
  speedRampPerBrick: 0.045,
  minNormalZ: 0.22, // prevents frustrating near-horizontal infinite loops
};

export const LASER = {
  speed: 19.5,
  cooldown: 0.24,
  radius: 0.08,
  length: 0.56,
  duration: 11.5,
};

export const GAME = {
  startingLives: 3,
  maxLives: 5,
  fixedDt: 1 / 120,      // smooth physics tick matching Retroid Pocket Duo 120Hz panels
  maxFrameDt: 0.05,
  powerupDropChance: 0.28,
  capsuleFallSpeed: 3.15,
  capsuleRadius: 0.34,
  hitstopDuration: 0.022,
};

// Glossy Wii-era candy ceramic brick palette
export const BRICK_TYPES = {
  EMPTY: '.',
  CORAL: 'R',    // glossy Wii red/coral
  ORANGE: 'O',   // warm tangerine
  SUN: 'Y',      // sunny lemon gold
  MINT: 'G',     // fresh Wii lime/mint
  SKY: 'B',      // iconic Wii sky blue
  BERRY: 'P',    // playful berry magenta
  PEARL: 'W',    // clean ceramic white
  SILVER: 'S',   // 2-HP brushed silver ceramic
  GOLD: 'X',     // indestructible chrome bumper
  BOMB: 'T',     // star explosive brick (clears 3x3 neighborhood)
};

export const BRICK_COLORS = {
  R: { main: 0xff5a67, emissive: 0x26080b, rim: 0xffb3b9, score: 100, hp: 1 },
  O: { main: 0xff9340, emissive: 0x2a1402, rim: 0xffcfa4, score: 110, hp: 1 },
  Y: { main: 0xffd23f, emissive: 0x291e00, rim: 0xfff0a8, score: 120, hp: 1 },
  G: { main: 0x3fd683, emissive: 0x062413, rim: 0xb1f5cf, score: 110, hp: 1 },
  B: { main: 0x2db2ff, emissive: 0x031a2c, rim: 0xa6e1ff, score: 100, hp: 1 },
  P: { main: 0xe665c7, emissive: 0x260820, rim: 0xf7b9ea, score: 130, hp: 1 },
  W: { main: 0xf4f8fc, emissive: 0x101820, rim: 0xffffff, score: 140, hp: 1 },
  S: { main: 0xb8c7d9, emissive: 0x162230, rim: 0xe9f3ff, score: 250, hp: 2, metallic: true },
  X: { main: 0xf2c14e, emissive: 0x3b2600, rim: 0xfff3bd, score: 0, hp: 999, indestructible: true, metallic: true },
  T: { main: 0xff6b2b, emissive: 0x4d1700, rim: 0xffe066, score: 300, hp: 1, explosive: true },
};
