// The ticket as a sword: drawn, forged, quenched, looked over and put in the barrel with the others.
// Every dot of the sword keeps its place on it through all the steps, so one step grows out of the last.
import { hammer, GRIP, BLOW } from './shapes.js';

/** The part of the dots that is the sword; the others are what stands around it. */
const SWORD = 0.55;
/** From the pommel to the point, in halves of the width. */
const [LEFT, GUARD, NECK, RIGHT] = [-0.84, -0.53, -0.5, 0.86];
/** Blows in one build, and where along the metal each one lands. */
const BLOWS = 6;
const LANDS = [-0.3, 0.25, -0.05, 0.4, 0.1, 0.5, 0.3];

const clamp = (x) => Math.max(0, Math.min(1, x));
const soft = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const mix = (a, b, k) => a + (b - a) * k;

/** Half the sword's width at a place along it. */
function half(x) {
  if (x < -0.77) return Math.sqrt(Math.max(0, 0.035 ** 2 - (x + 0.805) ** 2)) + 0.004;
  if (x < GUARD - 0.025) return 0.019 + 0.003 * Math.sin(x * 150);
  if (x < NECK) return 0.13;
  if (x < 0.68) return mix(0.054, 0.042, (x - NECK) / 1.18);
  return 0.042 * (1 - ((x - 0.68) / (RIGHT - 0.68)) ** 1.5);
}

/** What the barrel holds, as dots: x, y, z and how bright, with the barrel's rim at y = 0 and its foot at -1. */
function barrel(count, r) {
  const around = (radius, y, light, from = 0, to = Math.PI * 2) => {
    const a = from + (to - from) * r();
    return [Math.cos(a) * radius, y, Math.sin(a) * radius, light];
  };
  const belly = (y) => 0.5 + 0.09 * Math.sin(-y * Math.PI);
  const lean = (x, angle, [px, py, pz, light]) => [x + px * Math.cos(angle) + py * Math.sin(angle), py * Math.cos(angle) - px * Math.sin(angle), pz, light * (py < 0 ? 0.3 : 1)];
  const pole = (top, thick = 0.018) => [(r() * 2 - 1) * thick, -0.8 + (top + 0.8) * r(), (r() * 2 - 1) * thick, 0.55];
  const weapons = [
    // A spear
    () => lean(-0.3, -0.24, r() < 0.5 ? pole(0.72) : (() => { const k = r(); const w = 0.07 * (k < 0.25 ? k * 4 : (1 - k) / 0.75); return [(r() < 0.6 ? Math.sign(r() - 0.5) : r() * 2 - 1) * w, 0.7 + 0.32 * k, 0, 0.9]; })()),
    // An axe
    () => lean(0.3, 0.2, r() < 0.4 ? pole(0.78) : (() => { const k = r(); const reach = 0.05 + 0.25 * k; const y = (r() < 0.5 ? Math.sign(r() - 0.5) : r() * 2 - 1) * (0.07 + 0.15 * k * k); return r() < 0.35 ? [0.3 - 0.05 * (y / 0.22) ** 2, (r() * 2 - 1) * 0.22 + 0.58, 0, 1] : [reach, 0.58 + y, 0, 0.8]; })()),
    // A mace
    () => lean(0.14, 0.42, r() < 0.4 ? pole(0.56) : (() => { const a = r() * Math.PI * 2; const c = r() * 2 - 1; const s = Math.sqrt(1 - c * c); const spike = Math.round(a / 0.785) * 0.785; const isSpike = r() < 0.35; const d = isSpike ? 0.1 + 0.07 * r() : 0.1; const t = isSpike ? spike : a; const q = isSpike ? 1 : s; return [Math.cos(t) * q * d, 0.66 + Math.sin(t) * q * d, isSpike ? 0 : c * d, 0.85]; })()),
    // Another sword, its hilt up
    () => lean(-0.16, -0.5, (() => { const k = r(); if (k < 0.3) return [(r() * 2 - 1) * 0.17, 0.42 + r() * 0.03, 0, 0.95]; if (k < 0.5) return [(r() * 2 - 1) * 0.02, 0.45 + 0.2 * r(), 0, 0.7]; if (k < 0.6) { const a = r() * 6.283; return [Math.cos(a) * 0.04, 0.69 + Math.sin(a) * 0.04, 0, 0.95]; } return [(r() < 0.7 ? Math.sign(r() - 0.5) : 0) * 0.045, -0.8 + 1.22 * r(), 0, 0.75]; })()),
  ];
  return Array.from({ length: count }, (_, i) => {
    if (i % 20 > 7) return weapons[i % 4]();
    const k = r();
    if (k < 0.26) return around(belly(0), 0, 0.95);
    if (k < 0.5) return around(belly(-0.24) + 0.008, -0.22 - 0.05 * r(), 0.85);
    if (k < 0.74) return around(belly(-0.76) + 0.008, -0.74 - 0.05 * r(), 0.85);
    if (k < 0.82) return around(belly(-1), -1, 0.6);
    const a = (Math.floor(r() * 18) / 18) * Math.PI * 2;
    const y = -r();
    return [Math.cos(a) * belly(y), y, Math.sin(a) * belly(y), 0.45];
  });
}

/** The sword for `n` dots. `pose(work, clock)` readies a moment, and `place(i, out)` gives a dot's place in it. */
export function smithy(n) {
  const r = Math.random;
  const swords = Math.round(n * SWORD);
  const others = n - swords;
  // Each dot of the sword: where along it, where across (-1 to 1), which side, and its place in the billet and the drawing.
  const own = Array.from({ length: swords }, (_, i) => {
    const k = r();
    const x = k < 0.06 ? mix(LEFT, -0.77, r()) : k < 0.14 ? mix(-0.77, GUARD - 0.025, r()) : k < 0.24 ? mix(GUARD - 0.025, NECK, r()) : mix(NECK, RIGHT, r());
    const isBlade = x >= NECK;
    const q = r();
    const v = q < 0.42 ? Math.sign(r() - 0.5) * (0.94 + 0.06 * r()) : q < 0.56 && isBlade && x < 0.5 ? Math.sign(r() - 0.5) * 0.24 : r() * 2 - 1;
    const isStroke = i % 9 === 0;
    const sx = isStroke ? [GUARD - 0.025, NECK][(i / 9) % 2] : x;
    return { x, v, side: r() < 0.5 ? -1 : 1, isBlade, face: r(), b: r() * 2 - 1, sx, sy: isStroke ? r() * 2 - 1 : 0, edge: Math.sign(r() - 0.5), part: r() };
  });
  const tool = hammer(others, r);
  const store = barrel(others, r);
  const extra = Array.from({ length: others }, () => ({ a: r() * Math.PI * 2, b: r(), c: r(), d: r() }));
  let now = {};

  return {
    /** Gives the number of the blow that lands at this moment. */
    pose({ step, p, tall }, clock, scale, isStill) {
      const fat = Math.max(1, Math.min(1.9, 420 / scale));
      // How far the sword is rolled about its own length, for a look at both of its sides.
      const roll = isStill || !['review', 'code_review'].includes(step) ? 0 : Math.sin(clock * (step === 'review' ? 0.0007 : 0.0011)) * 1.15;
      const beat = p * BLOWS;
      const blow = Math.min(BLOWS - 1, Math.floor(beat));
      const f = p >= 1 ? 0.3 : beat - blow;
      now = {
        step, p, tall, clock, fat, roll,
        rc: Math.cos(roll), rs: Math.sin(roll),
        // The metal gives way right after each blow.
        made: p >= 1 ? 1 : soft((blow - 1 + soft(f * 4)) / (BLOWS - 1)),
        sunk: step === 'build' ? -tall * 0.34 : 0,
        drop: soft((p - 0.12) / 0.26),
        size: Math.min(0.42, tall * 0.74),
        over: mix(LANDS[blow], LANDS[blow + 1], soft((f - 0.12) / 0.6)),
        raised: f < 0.62 ? 0.5 * soft(f / 0.5) : 0.5 * (1 - ((f - 0.62) / 0.38) ** 2),
      };
      [now.hc, now.hs] = [Math.cos(now.raised), Math.sin(now.raised)];
      now.hit = now.sunk + mix(0.085, 0.05, now.made) * fat;
      return { blow: step === 'build' && p < 1 ? blow : 0, x: LANDS[blow], y: now.hit };
    },
    /** The hammer and the rest around the sword do not feel a blow. */
    isOnSword: (i) => i < swords,
    /** `out` becomes x, y, z, heat, light and whether it is done. */
    place(i, out) {
      const { step, p, tall, clock, fat, rc, rs, made, sunk } = now;
      out[5] = 0;
      if (i < swords) {
        const d = own[i];
        if (step === 'plan' || step === 'plan_approval') {
          const front = mix(-1, 1, p * 1.04);
          const isDrawn = d.sx < front;
          out[0] = d.sx;
          out[1] = (d.sy ? d.sy * 0.13 : d.edge * half(d.sx)) * fat;
          out[2] = 0;
          out[3] = step === 'plan_approval' ? 0.5 : isDrawn ? 0.9 * clamp(1 - (front - d.sx) / 0.22) : 0;
          out[4] = isDrawn ? 0.7 : 0;
          return;
        }
        const w = half(d.x) * fat;
        const thick = (d.isBlade ? 0.014 * (1 - Math.abs(d.v)) + 0.003 : 0.024 * Math.sqrt(1 - d.v * d.v)) * fat * d.side;
        let [x, y, z] = [d.x, d.v * w, thick];
        if (step === 'merged' || step === 'deploy') {
          // Point down in the barrel, its hilt up: it hangs above, and then it drops in.
          const k = tall / 1.02;
          const up = step === 'deploy' ? 0.42 : 0.5 * (1 - now.drop);
          const length = (x - LEFT) / (RIGHT - LEFT);
          const [across, high] = [(y / fat) * 1.35, 0.72 - length * 1.5];
          out[0] = (0.02 + across * 0.995 + high * 0.06) * k;
          out[1] = (high - across * 0.06 + up) * k - tall * 0.08;
          out[2] = z;
          const isInside = high + up < 0;
          out[3] = step === 'deploy' ? 0 : 0.42;
          out[4] = (step === 'deploy' ? 0.35 : 0.85) * (isInside ? 0.3 : 1);
          out[5] = step === 'merged' ? 1 : 0;
          return;
        }
        if (step === 'build') {
          // A plain bar at first. Each blow makes it more of a sword.
          const bx = mix(-0.5, 0.55, (d.x - LEFT) / (RIGHT - LEFT));
          const by = d.part < 0.5 ? d.edge * 0.075 : d.v * 0.075;
          x = mix(bx, x, made);
          y = mix(by * fat, y, made) + sunk;
          z = mix(d.b * 0.05, z, made);
          out[0] = x; out[1] = y; out[2] = z;
          out[3] = 0.5 + 0.42 * clamp(1 - Math.abs(x - now.over) / 0.4);
          out[4] = 0.55;
          return;
        }
        out[0] = x;
        out[1] = y * rc - z * rs;
        out[2] = y * rs + z * rc;
        out[3] = 0;
        out[4] = Math.abs(d.v) > 0.93 || d.side * z * rc > 0 ? 0.78 : 0.5;
        if (step === 'checks') {
          // Quenched from the hilt to the point.
          const front = mix(-1, 1.15, p);
          out[3] = x > front ? 0.6 : 0.95 * clamp(1 - (front - x) / 0.12);
        } else if (step === 'review') {
          for (let k = 0; k < 4; k++) out[3] = Math.max(out[3], 0.5 * clamp(1 - Math.abs(x - hoop(k, clock)) / 0.07));
        } else {
          // It waits for its person: the hilt is out to take, and light runs down the blade.
          if (!d.isBlade) out[3] = 0.5;
          const glint = ((clock * 0.0006) % 2.6) - 1;
          out[4] += 0.5 * clamp(1 - Math.abs(x + y * 2 - glint) / 0.09);
        }
        return;
      }
      const j = i - swords;
      const e = extra[j];
      if (step === 'build') {
        const [lx, ly, lz] = tool[j];
        const [gx, gy] = [lx - GRIP[0], ly - GRIP[1]];
        const size = now.size;
        out[0] = now.over + (GRIP[0] + gx * now.hc + gy * now.hs - BLOW[0]) * size;
        out[1] = now.hit + (GRIP[1] - gx * now.hs + gy * now.hc - BLOW[1]) * size;
        out[2] = lz * size;
        out[3] = 0;
        out[4] = 0.75;
      } else if (step === 'plan' || step === 'plan_approval') {
        // The drawing's own lines: the middle, the two measures, and squared paper behind it.
        const x = e.b * 1.96 - 0.98;
        const low = -0.17 * fat;
        out[2] = 0;
        if (e.d < 0.16) [out[0], out[1], out[4]] = [Math.floor(x * 22) / 22 + (e.c * 0.62) / 22, 0, 0.5];
        else if (e.d < 0.32) [out[0], out[1], out[4]] = [mix(LEFT, RIGHT, e.b), low, 0.5];
        else if (e.d < 0.38) [out[0], out[1], out[4]] = [[LEFT, GUARD, RIGHT][j % 3], low + (e.c - 0.5) * 0.07 * fat, 0.6];
        else {
          const cell = 0.07 * fat;
          const isUp = j % 2;
          out[0] = isUp ? Math.round(x / cell) * cell : x;
          const y = (e.c * 2 - 1) * tall * 0.94;
          out[1] = isUp ? y : Math.round(y / cell) * cell;
          out[4] = 0.13;
        }
        out[3] = 0;
        if (out[0] > mix(-1, 1, p * 1.04)) out[4] = 0;
      } else if (step === 'checks') {
        // Steam, where the hot steel goes in.
        const t = (e.c + clock * 0.0004 * (0.6 + e.d)) % 1;
        const front = mix(-1, 1.15, p);
        out[0] = Math.min(0.9, front) - 0.12 * e.b * e.b + (Math.sin(e.a) * 0.13 - 0.06) * t * t + Math.sin(e.a * 3 + clock * 0.002 + t * 5) * 0.022 * t;
        out[1] = (0.03 + t * 0.34 * (0.4 + e.d)) * Math.min(fat, 1.5);
        out[2] = (e.b - 0.5) * 0.1;
        out[3] = 0;
        out[4] = p >= 1 ? 0 : 0.5 * Math.min(1, t * 8) * (1 - t) ** 1.6;
      } else if (step === 'review') {
        // Four reviewers, each with its own ring around the blade.
        const size = 0.19 * fat * (0.99 + 0.02 * e.c);
        const turn = e.a + clock * 0.0005;
        out[0] = hoop(j % 4, clock) + Math.sin(turn) * size * 0.36 + (e.b - 0.5) * 0.012;
        out[1] = Math.cos(turn) * size;
        out[2] = Math.sin(turn) * size;
        out[3] = 0.3;
        out[4] = 0.6;
      } else if (step === 'merged' || step === 'deploy') {
        const [x, y, z, light] = store[j];
        const k = tall / 1.02;
        out[0] = x * k;
        out[1] = (y - z * 0.2) * k - tall * 0.08;
        out[2] = z * k;
        out[3] = 0;
        out[4] = light * (step === 'deploy' ? 0.4 : 0.8);
      } else {
        const d = own[j % swords];
        [out[0], out[1], out[2], out[3], out[4]] = [d.x, d.v * half(d.x) * fat * rc, d.v * half(d.x) * fat * rs, 0, 0];
      }
    },
  };
}
/** Where a reviewer's ring is along the sword. */
const hoop = (k, clock) => 0.1 + 0.68 * Math.sin(clock * 0.0009 + k * 1.75);
