// Glossy 3D capsule pickups that drop from broken bricks.
export const POWERUPS = {
  WIDE: {
    id: 'WIDE',
    code: 'W',
    name: 'WIDE',
    desc: 'Wide Paddle',
    color: '#20b6ff',
    hex: 0x20b6ff,
    accent: '#d8f3ff',
    duration: 14,
    weight: 18,
  },
  MULTI: {
    id: 'MULTI',
    code: 'M',
    name: 'MULTI',
    desc: 'Triple Ball',
    color: '#2ed179',
    hex: 0x2ed179,
    accent: '#d9ffea',
    duration: 0,
    weight: 17,
  },
  LASER: {
    id: 'LASER',
    code: 'L',
    name: 'LASER',
    desc: 'Twin Blasters',
    color: '#4e7bff',
    hex: 0x4e7bff,
    accent: '#dce5ff',
    duration: 12,
    weight: 16,
  },
  CATCH: {
    id: 'CATCH',
    code: 'C',
    name: 'CATCH',
    desc: 'Magnet Paddle',
    color: '#ffb020',
    hex: 0xffb020,
    accent: '#fff2d1',
    duration: 14,
    weight: 13,
  },
  FIRE: {
    id: 'FIRE',
    code: 'F',
    name: 'FIRE',
    desc: 'Pierce Ball',
    color: '#ff6338',
    hex: 0xff6338,
    accent: '#ffe1d6',
    duration: 9,
    weight: 12,
  },
  SLOW: {
    id: 'SLOW',
    code: 'D',
    name: 'SLOW',
    desc: 'Calm Tempo',
    color: '#23cfc2',
    hex: 0x23cfc2,
    accent: '#d2faf7',
    duration: 11,
    weight: 11,
  },
  SLIM: {
    id: 'SLIM',
    code: 'S',
    name: 'SLIM',
    desc: 'Risk ×1.5 Pts',
    color: '#ff4f6a',
    hex: 0xff4f6a,
    accent: '#ffdbe1',
    duration: 10,
    weight: 7,
  },
  LIFE: {
    id: 'LIFE',
    code: '1',
    name: '+1 UP',
    desc: 'Extra Ball',
    color: '#ec56b8',
    hex: 0xec56b8,
    accent: '#ffe0f4',
    duration: 0,
    weight: 6,
  },
};

export const POWERUP_LIST = Object.values(POWERUPS);
const TOTAL_WEIGHT = POWERUP_LIST.reduce((sum, p) => sum + p.weight, 0);

export function rollRandomPowerup(allowLife = true) {
  let pool = POWERUP_LIST;
  let total = TOTAL_WEIGHT;
  if (!allowLife) {
    pool = POWERUP_LIST.filter((p) => p.id !== 'LIFE');
    total = pool.reduce((sum, p) => sum + p.weight, 0);
  }
  let r = Math.random() * total;
  for (const p of pool) {
    r -= p.weight;
    if (r <= 0) return p.id;
  }
  return pool[0].id;
}
