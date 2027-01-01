// The shapes the dots take. Each is a function of n that answers n points (x, y, z), about 2 units wide,
// y up, with a fourth number for how hot the point always is and a fifth that is 1 on the hammer. Half of an
// object's dots lie on its edges, so it reads as a hairline drawing, half on its faces.
const TAU = Math.PI * 2;
export const FLOATS = 5;
/** The end of the hammer's handle, which it turns around, and where its head lands. */
export const GRIP = [1.5, 0.98];
export const BLOW = [0.2, 0.7];

// Seeded, so the anvil is the same one on every visit.
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Dots spread evenly along lines, each a list of points. */
function alongLines(lines, count, r, jitter = 0.004) {
  const segments = lines.flatMap((line) =>
    line.slice(1).map((b, i) => {
      const a = line[i];
      return { a, b, length: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) };
    }),
  );
  const total = segments.reduce((sum, { length }) => sum + length, 0);
  const out = [];
  let s = 0;
  let passed = 0;
  for (let i = 0; i < count; i++) {
    const at = ((i + r()) / count) * total;
    while (s < segments.length - 1 && passed + segments[s].length < at) passed += segments[s++].length;
    const { a, b, length } = segments[s];
    const t = Math.min(1, (at - passed) / (length || 1));
    out.push(a.map((v, k) => v + (b[k] - v) * t + (r() - 0.5) * jitter));
  }
  return out;
}

const pack = (points, n, r) => {
  // Shuffled, so that dots cross the whole shape when it turns into the next one.
  for (let i = points.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [points[i], points[j]] = [points[j], points[i]];
  }
  const out = new Float32Array(n * FLOATS);
  for (let i = 0; i < n; i++) {
    const [x, y, z, heat = 0, hammer = 0] = points[i % points.length];
    out.set([x, y, z, heat, hammer], i * FLOATS);
  }
  return out;
};

const CENTRE = 0.14;
// The waist and the foot, by height: [half length, half depth].
function waist(y) {
  if (y < -0.3) {
    const t = Math.min(1, (-0.3 - y) / 0.08);
    return [0.5 + 0.16 * t, 0.22 + 0.1 * t];
  }
  const s = (y + 0.3) / 0.5;
  const bend = Math.abs(2 * s - 1) ** 2.4;
  return [0.27 + (s > 0.5 ? 0.25 : 0.23) * bend, 0.13 + 0.09 * bend];
}
// The horn, from its root (0) to its tip (1): [x, centre y, radius].
function horn(t) {
  const radius = 0.205 * (1 - t) ** 0.62 + 0.006;
  return [-0.6 - 0.78 * t, 0.43 + 0.05 * t * t - radius, radius];
}
const heelBottom = (x) => (x < 0.5 ? 0.2 : 0.2 + 0.17 * ((x - 0.5) / 0.46) ** 1.3);

/** A claw hammer as it lies on the bar at the moment of the blow: its face down, its claw bent toward the hand. */
export function hammer(count, r) {
  const K = 1.22;
  const [cx, face] = BLOW;
  const up = (y) => face + y * K;
  const circle = (y, radius, steps = 28) => Array.from({ length: steps + 1 }, (_, i) => [cx + Math.cos((i / steps) * TAU) * radius * K, up(y), Math.sin((i / steps) * TAU) * radius * K]);
  // The round head and its neck, by height: [y, radius].
  const head = [[0, 0.08], [0.015, 0.09], [0.075, 0.09], [0.095, 0.078], [0.12, 0.054], [0.165, 0.052], [0.19, 0.066]];
  const radiusAt = (y) => {
    const k = Math.max(1, head.findIndex(([at]) => at >= y));
    const [[a, ra], [b, rb]] = [head[k - 1], head[k]];
    return ra + ((rb - ra) * (y - a)) / (b - a);
  };
  const edges = [circle(0, 0.08), circle(0.015, 0.09), circle(0.075, 0.09), circle(0.12, 0.054), circle(0.165, 0.052)];

  // The cheeks: a block with its corners cut off, widest where the handle goes in. [y, half width, half depth]
  const block = [[0.19, 0.06, 0.052], [0.235, 0.094, 0.07], [0.35, 0.094, 0.07], [0.41, 0.07, 0.062]];
  const corners = ([y, w, d]) => [[1, 0.45], [0.55, 1], [-0.55, 1], [-1, 0.45], [-1, -0.45], [-0.55, -1], [0.55, -1], [1, -0.45]].map(([a, b]) => [cx + a * w * K, up(y), b * d * K]);
  const rows = block.map(corners);
  rows.forEach((row) => edges.push([...row, row[0]]));
  for (let k = 0; k < 8; k++) edges.push(rows.map((row) => row[k]));

  // The claw: two prongs that bend over toward the handle and get thin. side is -1 or 1, out the top or the underside.
  const BEND = 0.25;
  const claw = (t, out, z) => {
    const a = Math.PI - t * 1.75;
    const far = BEND + out * (0.066 * (1 - t) ** 0.8 + 0.006);
    return [cx + (BEND + Math.cos(a) * far) * K, up(0.41 + Math.sin(a) * far), z * K];
  };
  const wide = (t) => 0.06 + 0.026 * t;
  const split = (t) => 0.036 * Math.max(0, (t - 0.22) / 0.78) ** 0.7;
  const run = (from, at) => Array.from({ length: 30 }, (_, i) => at(from + ((1 - from) * i) / 29));
  for (const side of [-1, 1]) {
    for (const out of [-1, 1]) edges.push(run(0, (t) => claw(t, out, side * wide(t))), run(0.22, (t) => claw(t, out, side * split(t))));
    edges.push([claw(1, 1, side * wide(1)), claw(1, -1, side * wide(1)), claw(1, -1, side * split(1)), claw(1, 1, side * split(1)), claw(1, 1, side * wide(1))]);
  }

  // The handle: a steel neck, narrow behind the head, that runs into a thick wooden grip.
  const from = [cx + 0.085 * K, up(0.295)];
  const thick = (t) => 0.05 - 0.016 * Math.sin(Math.min(1, t / 0.4) * Math.PI) + 0.03 * Math.min(1, Math.max(0, (t - 0.28) / 0.3)) ** 1.4 - 0.008 * Math.max(0, (t - 0.85) / 0.15) ** 3;
  const handle = (t, a) => [from[0] + (GRIP[0] - from[0]) * t, from[1] + (GRIP[1] - from[1]) * t + Math.sin(a) * thick(t), Math.cos(a) * thick(t) * 0.72];
  const WOOD = 0.4;
  const long = (start, end, a) => Array.from({ length: 24 }, (_, i) => handle(start + ((end - start) * i) / 23, a));
  for (let k = 0; k < 6; k++) edges.push(long(0, WOOD, (k / 6) * TAU));
  const grain = Array.from({ length: 14 }, (_, k) => long(WOOD + 0.015 + 0.03 * r(), 1, (k / 14) * TAU));
  for (const t of [WOOD, WOOD + 0.012, 1]) edges.push(Array.from({ length: 25 }, (_, i) => handle(t, (i / 24) * TAU)));

  const points = [...alongLines(edges, Math.round(count * 0.56), r), ...alongLines(grain, Math.round(count * 0.24), r, 0.006)];
  while (points.length < count) {
    const pick = r();
    const side = r() < 0.5 ? -1 : 1;
    if (pick < 0.3) {
      const y = r() * 0.19;
      const a = r() * TAU;
      points.push([cx + Math.cos(a) * radiusAt(y) * K, up(y), Math.sin(a) * radiusAt(y) * K]);
    } else if (pick < 0.62) points.push([cx + (r() * 2 - 1) * 0.07 * K, up(0.2 + 0.2 * r()), side * 0.066 * K]);
    else {
      const t = r();
      points.push(claw(t, side, (r() < 0.5 ? -1 : 1) * (split(t) + (wide(t) - split(t)) * r())));
    }
  }
  return points.map(([x, y, z]) => [x, y, z, 0, 1]);
}

/** The hot metal on the anvil. Its dots only know their number, 0 to 1 from left to right: dots.js writes words with them. */
export const CODE = 2;
export const METAL = 0.2;
const metal = (count, r) => Array.from({ length: count }, (_, i) => [i / count, 0, 0.03 + (r() - 0.5) * 0.03, 0.8, CODE]);

/** Where a word stands on the anvil's face: its middle, its foot, and how wide one letter is. */
export const PAGE = { middle: 0.25, bottom: 0.535, letter: 0.18 };
/** Each word as `count` dots that stand on the face, in the order they are written: x and y. */
export function written(words, count) {
  const EM = 200;
  const wide = EM * 0.6;
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  return words.map((word) => {
    pen.canvas.width = word.length * wide;
    pen.canvas.height = EM * 1.3;
    pen.font = `600 ${EM}px "Geist Mono Variable", monospace`;
    pen.fillText(word, 0, EM);
    const { data, width, height } = pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height);
    const ink = [];
    for (let x = 0; x < width; x += 2) for (let y = 0; y < height; y += 2) if (data[(y * width + x) * 4 + 3] > 127) ink.push([x, y]);
    const foot = ink.reduce((most, [, y]) => Math.max(most, y), 0);
    const out = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const [x, y] = ink[Math.floor(((i + Math.random()) / count) * ink.length)];
      out.set([PAGE.middle + ((x + Math.random() * 2 - width / 2) / wide) * PAGE.letter, PAGE.bottom + ((foot - y + Math.random() * 2) / wide) * PAGE.letter], i * 2);
    }
    return out;
  });
}

/** A London-pattern anvil: horn at the left, a step, the face, the heel at the right. */
export function anvil(total) {
  const r = random(7);
  const extra = [...hammer(Math.round(total * 0.24), r), ...metal(Math.round(total * METAL), r)];
  const n = total - extra.length;
  const lines = [];
  const faceTop = 0.52;
  const Z = 0.235;
  for (const z of [-Z, Z]) {
    const bottom = Array.from({ length: 12 }, (_, i) => -0.4 + (1.36 * i) / 11).map((x) => [x, heelBottom(x), z]);
    lines.push([[-0.4, faceTop, z], [0.96, faceTop, z]], bottom);
    lines.push([[0.96, faceTop, z], [0.96, heelBottom(0.96), z]], [[-0.4, faceTop, z], [-0.4, 0.2, z]]);
    const s = z * 0.86;
    lines.push([[-0.6, 0.44, s], [-0.4, 0.44, s]], [[-0.6, 0.2, s], [-0.4, 0.2, s]], [[-0.6, 0.44, s], [-0.6, 0.2, s]]);
  }
  for (const x of [-0.4, 0.96]) lines.push([[x, faceTop, -Z], [x, faceTop, Z]]);
  lines.push([[0.96, heelBottom(0.96), -Z], [0.96, heelBottom(0.96), Z]], [[-0.6, 0.44, -0.2], [-0.6, 0.44, 0.2]]);
  // The hardy hole, near the heel.
  lines.push([[0.7, faceTop, -0.05], [0.8, faceTop, -0.05], [0.8, faceTop, 0.05], [0.7, faceTop, 0.05], [0.7, faceTop, -0.05]]);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    lines.push(
      Array.from({ length: 24 }, (_, i) => {
        const [x, y, radius] = horn(i / 23);
        return [x, y + Math.sin(a) * radius, Math.cos(a) * radius];
      }),
    );
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      lines.push(
        Array.from({ length: 26 }, (_, i) => {
          const y = 0.2 - (0.72 * i) / 25;
          const [hx, hz] = waist(y);
          return [CENTRE + sx * hx, y, sz * hz];
        }),
      );
  for (const y of [-0.38, -0.52]) {
    const [hx, hz] = waist(y);
    const [a, b] = [CENTRE - hx, CENTRE + hx];
    lines.push([[a, y, -hz], [b, y, -hz], [b, y, hz], [a, y, hz], [a, y, -hz]]);
  }

  const points = alongLines(lines, Math.round(n * 0.5), r);
  while (points.length < n) {
    const pick = r();
    const side = r() < 0.5 ? -1 : 1;
    if (pick < 0.2) points.push([-0.4 + 1.36 * r(), faceTop, (r() * 2 - 1) * Z]);
    else if (pick < 0.4) {
      const x = -0.6 + 1.56 * r();
      const low = heelBottom(x);
      const high = x < -0.4 ? 0.44 : faceTop;
      points.push([x, low + (high - low) * r(), side * (x < -0.4 ? 0.2 : Z)]);
    } else if (pick < 0.44) points.push([0.96, 0.37 + 0.15 * r(), (r() * 2 - 1) * Z]);
    else if (pick < 0.64) {
      const [x, y, radius] = horn(1 - Math.sqrt(1 - r() * 0.98));
      const a = r() * TAU;
      points.push([x, y + Math.sin(a) * radius, Math.cos(a) * radius]);
    } else {
      const y = 0.2 - 0.72 * r();
      const [hx, hz] = waist(y);
      const u = (r() * 2 - 1) * hx;
      if (r() < 0.72) points.push([CENTRE + u, y, side * hz]);
      else points.push([CENTRE + side * hx, y, (r() * 2 - 1) * hz]);
    }
  }
  return pack([...points, ...extra], total, r);
}

/** Where the agents of a station stand on their ring: the worker first, at the lower left. */
export const agentAt = (i, count) => {
  const a = -2.3 - (i / count) * TAU;
  return [Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0];
};

/** One station's loop: a dashed ring with a ball for each agent, the worker's the largest. */
export const ring = (count) => (n) => {
  const r = random(11 + count);
  const points = [];
  const dashes = 64;
  for (let i = 0; i < n * 0.2; i++) {
    const a = ((Math.floor(r() * dashes) + r() * 0.5) / dashes) * TAU;
    const isInBall = Array.from({ length: count }, (_, k) => agentAt(k, count)).some(([x, y], k) => Math.hypot(Math.cos(a) * 0.86 - x, Math.sin(a) * 0.86 - y) < (k ? 0.14 : 0.2));
    if (!isInBall) points.push([Math.cos(a) * 0.86, Math.sin(a) * 0.86, (r() - 0.5) * 0.008]);
  }
  for (let i = 0; i < n * 0.06; i++) {
    const a = r() * TAU;
    points.push([Math.cos(a) * 1.02, Math.sin(a) * 1.02, 0]);
  }
  const weights = Array.from({ length: count }, (_, i) => (i ? 1 : 1.9));
  const sum = weights.reduce((a, b) => a + b, 0);
  const left = n - points.length;
  weights.forEach((weight, i) => {
    const [x, y] = agentAt(i, count);
    const radius = i ? 0.105 : 0.165;
    const share = Math.ceil((left * weight) / sum);
    for (let k = 0; k < share; k++) {
      // A spiral over the ball, so its dots sit in rows.
      const z = 1 - (2 * (k + 0.5)) / share;
      const a = k * 2.399963;
      const flat = Math.sqrt(1 - z * z);
      points.push([x + Math.cos(a) * flat * radius, y + Math.sin(a) * flat * radius, z * radius, i ? 0.3 : 0.5]);
    }
  });
  return pack(points.slice(0, n), n, r);
};

function boxLines([cx, cy, cz], [hx, hy, hz]) {
  const p = (a, b, c) => [cx + a * hx, cy + b * hy, cz + c * hz];
  const loop = (b) => [p(-1, b, -1), p(1, b, -1), p(1, b, 1), p(-1, b, 1), p(-1, b, -1)];
  return [loop(-1), loop(1), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => [p(a, -1, c), p(a, 1, c)])];
}

/**
 * A brick hearth with a fire in its mouth and a chimney, `size` times as large, around (cx, cy, cz).
 * Its lines, and its fire as points.
 */
function hearth([cx, cy, cz], size) {
  const at = (x, y, z) => [cx + x * size, cy + y * size, cz + z * size];
  const lines = [];
  const box = (x, y, z, hx, hy, hz) => lines.push(...boxLines([0, 0, 0], [hx, hy, hz]).map((line) => line.map(([a, b, c]) => at(a + x, b + y, c + z))));
  box(0, -0.34, 0, 0.66, 0.4, 0.46);
  box(0, 0.1, 0, 0.72, 0.04, 0.52);
  // The hood narrows into the chimney.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) lines.push([at(sx * 0.6, 0.14, sz * 0.42), at(sx * 0.2, 0.52, sz * 0.18), at(sx * 0.2, 1, sz * 0.18)]);
  for (const [x, y, z] of [[0.2, 0.52, 0.18], [0.2, 1, 0.18]]) lines.push([at(-x, y, -z), at(x, y, -z), at(x, y, z), at(-x, y, z), at(-x, y, -z)]);
  // The mouth, an arch in the front.
  const arch = (w, top) => [at(-w, -0.62, 0.465), ...Array.from({ length: 25 }, (_, i) => at(-Math.cos((i / 24) * Math.PI) * w, top + Math.sin((i / 24) * Math.PI) * w * 0.72, 0.465)), at(w, -0.62, 0.465), at(-w, -0.62, 0.465)];
  lines.push(arch(0.34, -0.3), arch(0.4, -0.3));
  const bricks = [];
  for (let row = 0; row < 5; row++) {
    const y = -0.66 + row * 0.15;
    const open = (x) => Math.abs(x) < 0.4 && y < -0.3 + 0.29 * Math.sqrt(Math.max(0, 1 - (x / 0.4) ** 2));
    for (let x = -0.66; x < 0.65; x += 0.06) if (!open(x + 0.03) && !open(x) && !open(x + 0.06)) bricks.push([at(x, y, 0.46), at(Math.min(0.66, x + 0.06), y, 0.46)]);
    for (let k = 0; k < 6; k++) {
      const x = -0.66 + k * 0.264 + (row % 2) * 0.132;
      if (x < 0.66 && !open(x)) bricks.push([at(x, y, 0.46), at(x, Math.min(0.06, y + 0.15), 0.46)]);
    }
    bricks.push([at(-0.66, y, -0.46), at(-0.66, y, 0.46)], [at(0.66, y, -0.46), at(0.66, y, 0.46)]);
  }
  const fire = (r) => {
    const height = r() ** 1.7;
    const x = (r() * 2 - 1) * 0.3 * (1 - height * 0.75);
    return [...at(x + Math.sin(height * 9) * 0.03, -0.6 + height * 0.5, 0.2 + r() * 0.24), 1 - height * 0.62];
  };
  return { lines, bricks, fire };
}

/** Mini Forge: one hearth. */
export function mini(n) {
  const r = random(23);
  const { lines, bricks, fire } = hearth([0, -0.06, 0], 0.98);
  return pack([...alongLines(lines, Math.round(n * 0.5), r), ...alongLines(bricks, Math.round(n * 0.26), r), ...Array.from({ length: Math.round(n * 0.24) }, () => fire(r))], n, r);
}

/** Kubernetes: as many as there is work for. */
export function cluster(n) {
  const r = random(31);
  const places = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((z) => [x * 0.66, -0.1, z * 0.66]));
  const share = Math.floor(n / places.length);
  const points = places.flatMap((place) => {
    const { lines, fire } = hearth(place, 0.34);
    return [...alongLines(lines, Math.round(share * 0.72), r), ...Array.from({ length: Math.round(share * 0.28) }, () => fire(r))];
  });
  return pack(points, n, r);
}

/**
 * Words, drawn by the page's own font and then taken apart into dots: almost half of them on the edges
 * of the letters, so that they stay easy to read. 2 wide and in the middle of 0; `hot` is where they burn.
 */
export const words = (lines, hot) => (n) => {
  const EM = 260;
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const font = () => {
    pen.font = `550 ${EM}px "Geist Variable", sans-serif`;
    pen.letterSpacing = `${-0.045 * EM}px`;
  };
  font();
  const width = Math.ceil(Math.max(...lines.map((line) => pen.measureText(line).width)));
  const last = lines.length - 1;
  const burnsFrom = pen.measureText(lines[last].slice(0, lines[last].indexOf(hot))).width;
  canvas.width = width;
  canvas.height = Math.ceil(EM * (0.98 * last + 1.02));
  font();
  lines.forEach((line, i) => pen.fillText(line, 0, EM * (0.76 + 0.98 * i)));
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  const isInk = (x, y) => x >= 0 && y >= 0 && x < canvas.width && y < canvas.height && data[(y * canvas.width + x) * 4 + 3] > 127;
  const edge = [];
  const inside = [];
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < canvas.width; x++) {
      if (!isInk(x, y)) continue;
      const isEdge = !isInk(x - 1, y) || !isInk(x + 1, y) || !isInk(x, y - 1) || !isInk(x, y + 1);
      (isEdge ? edge : inside).push([x, y]);
    }
  const out = new Float32Array(n * FLOATS);
  for (let i = 0; i < n; i++) {
    const from = i % 20 < 9 ? edge : inside;
    const [x, y] = from[Math.floor(Math.random() * from.length)];
    const burns = y > EM * (0.98 * last + 0.02) && x > burnsFrom;
    const z = (Math.random() - 0.5) * 0.05;
    out.set([((x + Math.random()) / canvas.width) * 2 - 1, (canvas.height / 2 - y - Math.random()) / (canvas.width / 2), z, burns ? 0.5 + Math.random() * 0.35 : 0, 0], i * FLOATS);
  }
  return out;
};
