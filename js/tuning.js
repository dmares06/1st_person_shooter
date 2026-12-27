// Every number that decides how the game FEELS lives here.
// Live-edit from the pause menu ("Tuning"), or `TUNING.x = y` in the console.
export const DEFAULTS = {
  // --- breath & sway (mils: 1 mil = 1 m at 1000 m)
  breathTime: 4.0,          // s of steady aim before you run out
  breathRecover: 3.5,       // s from empty to full
  swayMils: 1.5,            // baseline scope sway
  swayHeldMils: 0.06,       // sway while holding breath
  swayWinded: 2.3,          // sway multiplier right after running out
  // --- ballistics
  bulletSpeed: 620,         // m/s. Lower = longer travel, more lead, more drop
  gravity: 9.81,            // m/s^2 on the bullet
  zeroRange: 200,           // m at which crosshair = impact
  windStrength: 5,          // m/s, strongest gust
  windDrift: 0.7,           // m/s^2 of push per m/s of wind
  hitPadding: 0.05,         // m of forgiveness around every hitbox
  // --- rifle
  boltTime: 1.2,            // s between shots
  reloadTime: 2.6,          // s
  recoilMils: 30,           // how hard the scope kicks
  recoilDriftMils: 6,       // how far off target you end up
  magSize: 5,
  reserveAmmo: 40,
  // --- aiming
  mouseSens: 1.0,
  scopeSens: 1.0,           // extra multiplier while scoped
  touchSens: 1.0,
  // --- explosions
  explosionSize: 1.0,       // visual scale
  explosionRadius: 13,      // m lethal / chain-reaction radius
  fuelDelay: 0.3,           // s between fuel tank hit and fireball
  engineDelay: 1.7,         // s an engine burns before it goes
  shake: 1.0,
  soundSpeed: 800,          // m/s. Real is 343; faster keeps the boom tied to the flash
  // --- enemies
  convoySpeed: 8,           // m/s
  convoyAlertSpeed: 13,
  alertRadius: 26,          // m around a bullet impact that alerts enemies
  alertTime: 14,            // s until they calm down
  enemyDamage: 4,           // per round that hits you
  enemyRampTime: 5,         // s of scoped exposure until gunners are dialled in
  enemyMaxHit: 0.4,         // hit chance per round once dialled in
  regenDelay: 4,            // s out of fire before healing
  regenRate: 14,            // health/s
};

// [key, label, min, max, step] — the sliders in the tuning panel, in the order worth tuning.
export const SLIDERS = [
  ['breathTime', 'Breath hold (s)', 1.5, 9, 0.1],
  ['swayMils', 'Sway (mils)', 0, 5, 0.1],
  ['swayWinded', 'Out-of-breath sway ×', 1, 5, 0.1],
  ['bulletSpeed', 'Bullet speed (m/s)', 250, 1100, 10],
  ['gravity', 'Bullet drop (g)', 0, 20, 0.1],
  ['windStrength', 'Wind strength (m/s)', 0, 14, 0.5],
  ['windDrift', 'Wind drift', 0, 2, 0.05],
  ['explosionSize', 'Explosion size', 0.4, 2.2, 0.05],
  ['explosionRadius', 'Blast radius (m)', 4, 30, 1],
  ['fuelDelay', 'Fuel tank delay (s)', 0, 1.5, 0.05],
  ['recoilMils', 'Recoil kick (mils)', 0, 80, 1],
  ['recoilDriftMils', 'Recoil drift (mils)', 0, 25, 0.5],
  ['boltTime', 'Bolt cycle (s)', 0.4, 2.5, 0.05],
  ['shake', 'Screen shake', 0, 2, 0.05],
  ['mouseSens', 'Mouse sensitivity', 0.2, 3, 0.05],
  ['scopeSens', 'Scoped sensitivity', 0.2, 3, 0.05],
  ['touchSens', 'Touch sensitivity', 0.2, 3, 0.05],
  ['convoySpeed', 'Convoy speed (m/s)', 0, 20, 0.5],
  ['alertRadius', 'Alert radius (m)', 5, 80, 1],
  ['enemyDamage', 'Enemy damage', 0, 25, 1],
];

const KEY = 'ridgeline.tuning.v1';
export const TUNING = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  for (const k in saved) if (k in DEFAULTS && Number.isFinite(saved[k])) TUNING[k] = saved[k];
} catch { /* storage blocked: defaults are fine */ }

// Only differences from the defaults are stored, so changed defaults still reach old players.
export function saveTuning() {
  const diff = {};
  for (const k in DEFAULTS) if (TUNING[k] !== DEFAULTS[k]) diff[k] = TUNING[k];
  try { localStorage.setItem(KEY, JSON.stringify(diff)); } catch { /* ignore */ }
  return diff;
}
export function resetTuning() { Object.assign(TUNING, DEFAULTS); saveTuning(); }
if (typeof window !== 'undefined') window.TUNING = TUNING;
