// The dots behind the page: one set that is the anvil, and turns into what a section is about as it
// scrolls by. They lean toward the mouse, step aside for it and heat up under it; a click is a hammer
// blow.
import { anvil, ring, mini, cluster, words, written, FLOATS as WIDE, GRIP, BLOW, CODE, METAL, PAGE } from './shapes.js';
import { smithy } from './sword.js';

const SHAPES = { anvil, ring3: ring(3), ring5: ring(5), mini, cluster, words: words(['Strike while', 'it’s hot.'], 'hot.') };
// How far each shape is turned at rest: [around y, around x].
const REST = { anvil: [0.42, 0.24], ring3: [0, 0.1], ring5: [0, 0.1], mini: [0.5, 0.2], cluster: [0.6, 0.5], words: [0, 0], sword: [0.16, 0.1] };
// Where embers come from, in each shape that burns.
const spread = (half) => (Math.random() * 2 - 1) * half;
const HOT = {
  anvil: () => [0.23 + spread(0.38), 0.6, spread(0.06)],
  mini: () => (Math.random() < 0.6 ? [spread(0.18), 0.95, spread(0.15)] : [spread(0.25), -0.4, 0.4]),
  words: () => [0.05 + Math.random() * 0.25, -0.05, 0],
  cluster: () => [Math.round(spread(1.49)) * 0.66, 0.25, Math.round(spread(1.49)) * 0.66],
};
/** How far the hammer is raised at rest, in radians. */
const HANGS = 0.36;
/** One station turns into the next: its ring melts together for MELT ms, and bursts out again until OUT. */
export const MELT = 420;
const OUT = 1500;
/** What the hammer writes, a step a blow, and how long it takes, in ms. */
const STEPS = ['plan', 'build', 'review', 'merge', 'deploy'];
const WRITES = 1300;
const SPARKS = 420;
const EMBERS = 70;
const FLOATS = 5;

const VERTEX = `
attribute vec2 at; attribute float size; attribute float light; attribute float heat;
uniform vec2 screen; uniform float dpr; uniform float top;
varying float vLight; varying float vHeat;
void main() {
  gl_Position = vec4(at.x / screen.x * 2.0 - 1.0, 1.0 - (at.y - top) / screen.y * 2.0, 0.0, 1.0);
  gl_PointSize = size * dpr; vLight = light; vHeat = heat;
}`;
// Cold is the page's own ink; hot goes through the app's two warm colours, an agent's and a person's.
// Below zero is done, in the app's green.
const FRAGMENT = `
precision mediump float;
varying float vLight; varying float vHeat; uniform float round;
void main() {
  float edge = 1.0;
  if (round > 0.5) edge = 1.0 - smoothstep(0.32, 0.5, length(gl_PointCoord - 0.5));
  vec3 colour = mix(vec3(0.91, 0.91, 0.93), vec3(0.88, 0.44, 0.33), smoothstep(0.0, 0.3, vHeat));
  colour = mix(colour, vec3(0.97, 0.55, 0.2), smoothstep(0.25, 0.6, vHeat));
  colour = mix(colour, vec3(1.0, 0.9, 0.72), smoothstep(0.6, 1.0, vHeat));
  colour = mix(colour, vec3(0.43, 0.75, 0.45), clamp(-vHeat, 0.0, 1.0));
  float alpha = min(1.0, vLight + abs(vHeat) * 0.5) * edge;
  gl_FragColor = vec4(colour * alpha, alpha);
}`;

function program(gl) {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  ['at', 'size', 'light', 'heat'].forEach((name, i) => gl.bindAttribLocation(made, i, name));
  gl.linkProgram(made);
  return gl.getProgramParameter(made, gl.LINK_STATUS) ? made : null;
}

export function startDots(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  const shader = gl && program(gl);
  // Without WebGL the drawn mark under the canvas stays.
  if (!shader) return null;
  document.documentElement.classList.add('has-dots');

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const n = innerWidth < 700 ? 6000 : 13000;
  const made = {};
  const shapeOf = (name) => (made[name] ??= SHAPES[name](n));

  const slots = [...document.querySelectorAll('[data-shape]')];
  const at = new Float32Array(n * 3);
  const off = new Float32Array(n * 2);
  const vel = new Float32Array(n * 2);
  const heat = new Float32Array(n);
  const pace = new Float32Array(n);
  const base = new Float32Array(n);
  const points = new Float32Array(n * FLOATS);
  for (let i = 0; i < n; i++) {
    pace[i] = 0.035 + Math.random() * 0.075;
    const a = Math.random() * Math.PI * 2;
    const far = 1.2 + Math.random() * 2.4;
    at[i * 3] = Math.cos(a) * far;
    at[i * 3 + 1] = Math.sin(a) * far * 0.7;
    at[i * 3 + 2] = (Math.random() - 0.5) * 2;
  }
  const sparks = Array.from({ length: SPARKS }, () => ({ life: 0, x: 0, y: 0, vx: 0, vy: 0, fade: 0 }));
  const streaks = new Float32Array(SPARKS * 2 * FLOATS);
  const embers = Array.from({ length: EMBERS }, () => ({ life: 0, x: 0, y: 0, drift: 0, rise: 0, phase: 0 }));
  const glows = new Float32Array(EMBERS * FLOATS);
  let nextSpark = 0;

  gl.useProgram(shader);
  const uniform = (name) => gl.getUniformLocation(shader, name);
  const [uScreen, uDpr, uRound, uTop] = ['screen', 'dpr', 'round', 'top'].map(uniform);
  const [pointBuffer, sparkBuffer, emberBuffer] = [0, 1, 2].map(() => gl.createBuffer());
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const draw = (buffer, data, mode, count) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    [[2, 0], [1, 2], [1, 3], [1, 4]].forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
    });
    gl.uniform1f(uRound, mode === gl.POINTS ? 1 : 0);
    gl.drawArrays(mode, 0, count);
  };

  const pointer = { x: -1e4, y: -1e4, speed: 0, seen: -1e9 };
  const lean = { x: 0, y: 0 };
  const turn = { y: REST.anvil[0], x: REST.anvil[1] };
  const blows = [];
  // The ticket's sword: what the page says about the step it is in, and the last blow on it.
  let workNow;
  let sword;
  let struck = 0;
  const spot = new Float32Array(6);
  const light = new Float32Array(n);
  // The words on the anvil: each as dots once the font is there, the one being written, and since when.
  const letters = Math.round(n * METAL);
  let code = null;
  let line = 0;
  let writing = 0;
  document.fonts.load('650 20px "Geist Mono Variable"').catch(() => {}).then(() => {
    code = written(STEPS, letters);
    writing = 0;
    wake();
  });
  // The agents go round their ring, the way the work is handed on.
  let orbit = 0;
  // Time since the ring began to melt (-1 when it does not), and how far out it is, 1 on its way round.
  let melting = -1;
  let reachOut = 1;
  function melt(dt) {
    if (melting < 0 || paused) {
      melting = -1;
      reachOut = 1;
      return false;
    }
    const before = melting;
    melting += dt;
    if (melting < MELT) reachOut = 1 - 0.9 * (melting / MELT) ** 2.4;
    else {
      const out = Math.min(1, (melting - MELT) / (OUT - MELT));
      // Out fast, a little too far, and back.
      reachOut = 0.1 + 0.9 * (1 + 2.1 * (out - 1) ** 3 + 1.1 * (out - 1) ** 2);
    }
    orbit -= dt * 0.0042 * (1 - Math.min(1, melting / OUT)) ** 1.5;
    if (melting >= OUT) melting = -1;
    return before < MELT && melting >= MELT;
  }
  // The hammer: how far it is raised, and its swing, in ms since it began (-1 at rest).
  let raised = HANGS;
  let swing = -1;
  let paused = still.matches;
  let slot = slots[0];
  let shown = 0;
  let last = 0;
  let clock = 0;
  let nextBlow = 2600;
  let raf = 0;
  let canvasAt = -1;

  /** The slot nearest the middle of the screen, and how much of it is there to see. */
  function look() {
    let best;
    let least = Infinity;
    for (const candidate of slots) {
      const box = candidate.getBoundingClientRect();
      if (!box.width || box.bottom < 0 || box.top > innerHeight) continue;
      const distance = Math.abs(box.top + box.height / 2 - innerHeight / 2);
      if (distance < least) [best, least] = [candidate, distance];
    }
    return best;
  }

  // Where a point of the shape is on the screen, for what the page itself puts on it.
  let project = () => [0, 0, 0];

  function throwSparks(x, y, power) {
    const count = Math.round(34 * power);
    for (let i = 0; i < count; i++) {
      const spark = sparks[nextSpark++ % SPARKS];
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.7;
      const speed = (3 + Math.random() ** 2 * 15) * power;
      Object.assign(spark, { x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * 0.8, life: 1, fade: 0.011 + Math.random() * 0.022 });
    }
  }

  function strike(x, y, power = 1) {
    if (paused) return;
    blows.push({ x, y, power });
    throwSparks(x, y, power);
    wake();
  }

  /** The hammer's whole blow: up a little, down hard, the hit, and back to where it hangs. */
  function moveHammer(dt) {
    const hangs = HANGS + Math.sin(clock * 0.0011) * 0.03;
    if (swing < 0) {
      raised += (hangs - raised) * 0.12;
      return;
    }
    const before = swing;
    swing += dt;
    if (swing < 190) raised = hangs + 0.16 * Math.sin((swing / 190) * (Math.PI / 2));
    else if (swing < 300) raised = (hangs + 0.16) * (1 - ((swing - 190) / 110) ** 2);
    else raised = hangs * (1 - Math.exp(-(swing - 300) / 130)) * (1 + 0.1 * Math.sin((swing - 300) / 60) * Math.exp(-(swing - 300) / 200));
    if (before < 300 && swing >= 300) {
      raised = 0;
      const [x, y] = project(BLOW[0], BLOW[1], 0);
      strike(x, y, 1.15);
      // The blow melts this line, and the next one is written after it.
      line = (line + 1) % STEPS.length;
      writing = -260;
    }
    if (swing > 1100) swing = -1;
  }
  const hammer = () => {
    if (swing < 0 || swing > 420) swing = 0;
    // Whoever swung it, the next blow by itself waits its full time from here.
    nextBlow = clock + 3600 + Math.random() * 2400;
    wake();
  };

  function frame(now) {
    raf = 0;
    const dt = last ? Math.min(40, now - last) : 16;
    last = now;
    const t = dt / 16.7;
    const width = canvas.clientWidth;
    const height = innerHeight;
    const tall = canvas.clientHeight;
    // The canvas lies around the window, and never past the end of the page.
    const at0 = Math.max(0, Math.min(scrollY - (tall - height) / 2, document.body.offsetHeight - tall));
    if (at0 !== canvasAt) canvas.style.transform = `translateY(${(canvasAt = at0)}px)`;
    const canvasTop = canvas.getBoundingClientRect().top;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(tall * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(tall * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    const found = look();
    if (found) slot = found;
    const box = slot.getBoundingClientRect();
    const name = slot.dataset.shape;
    const isSword = name === 'sword';
    const shape = isSword ? null : shapeOf(name);
    const isAnvil = name === 'anvil';
    const isWords = name === 'words';
    const isRing = name.startsWith('ring');
    const visible = found ? Math.max(0, Math.min(1, (Math.min(box.bottom, height) - Math.max(box.top, 0)) / Math.min(box.height, height) * 1.7 - 0.35)) : 0;
    shown += (visible - shown) * (paused ? 1 : 1 - 0.86 ** t);

    if (!paused) {
      clock += dt;
      orbit = (orbit - dt * 0.00017) % (Math.PI * 2);
    }
    const isHit = melt(dt);
    if (isAnvil && !paused && shown > 0.3) writing += dt;
    const pen = paused ? 2 : writing / WRITES;
    const [oc, os] = [Math.cos(orbit), Math.sin(orbit)];
    const inside = pointer.x > -1e3;
    lean.x += ((inside ? (pointer.x / width) * 2 - 1 : 0) - lean.x) * (1 - 0.94 ** t);
    lean.y += ((inside ? (pointer.y / height) * 2 - 1 : 0) - lean.y) * (1 - 0.94 ** t);
    const [restY, restX] = REST[name];
    const sway = isAnvil ? Math.sin(clock * 0.00042) * 0.2 : Math.sin(clock * 0.0003) * 0.12;
    const settle = paused ? 1 : 1 - 0.93 ** t;
    // Words hardly turn, so that they can be read.
    const loose = isWords || isSword ? 0.3 : 1;
    turn.y += (restY + (sway + lean.x * 0.34) * loose - turn.y) * settle;
    turn.x += (restX + lean.y * 0.16 * loose - turn.x) * settle;
    const [cy, sy, cx, sx] = [Math.cos(turn.y), Math.sin(turn.y), Math.cos(turn.x), Math.sin(turn.x)];
    const scale = isWords || isSword ? box.width / 2 : Math.min(box.width / (isAnvil ? 3.6 : 2.3), box.height / (isAnvil ? 2.2 : 2.3));
    const middleX = box.left + box.width / 2 - (isAnvil ? scale * 0.06 : 0);
    const middleY = box.top + box.height / 2 + (isAnvil ? scale * 0.5 : 0);
    const F = 4.2;
    const isStart = isSword && shown < 0.05;
    project = (x, y, z) => {
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const y1 = y * cx - z1 * sx;
      const k = F / (F - (y * sx + z1 * cx));
      return [middleX + x1 * scale * k, middleY - y1 * scale * k, k];
    };

    if (isSword) {
      sword ??= smithy(n);
      const work = workNow();
      const { blow, x, y } = sword.pose({ ...work, tall: box.height / box.width }, clock, scale, paused);
      if (blow > struck && !paused) strike(...project(x, y, 0), 0.62);
      struck = blow;
    }

    // The ring has melted into one: a blow, and the next station bursts out of it.
    if (isHit && isRing) strike(middleX, middleY, 1.3);

    // Nobody at the anvil: the hammer falls by itself now and then.
    if (isAnvil && !paused && shown > 0.6 && clock > nextBlow) {
      if (now - pointer.seen > 1200) hammer();
      else nextBlow = clock + 1200;
    }
    if (paused) raised = HANGS;
    else moveHammer(dt);
    const [hc, hs] = [Math.cos(raised), Math.sin(raised)];

    const reach = Math.max(46, scale * (isSword ? 0.12 : isWords ? 0.2 : 0.3));
    // Large letters need larger dots to look as full.
    const grain = Math.max(1, Math.min(1.5, scale / 440));
    const push = isWords || isSword ? 1.9 : 0.85;
    const hits = blows.splice(0);
    const cooling = 0.968 ** t;
    const drag = 0.87 ** t;
    for (let i = 0; i < n; i++) {
      const [j, k3, s] = [i * 2, i * 3, i * WIDE];
      if (isSword) sword.place(i, spot);
      let [tx, ty] = isSword ? spot : [shape[s], shape[s + 1]];
      const tz = isSword ? spot[2] : shape[s + 2];
      const isHammer = !isSword && shape[s + 4] === 1;
      let own = isSword ? spot[3] : shape[s + 3];
      const isDone = isSword && spot[5] === 1;
      if (isRing) {
        [tx, ty] = [(tx * oc - ty * os) * reachOut, (tx * os + ty * oc) * reachOut];
        if (melting >= 0) heat[i] = Math.max(heat[i], 1.15 * (1 - reachOut));
      }
      const isCode = isAnvil && shape[s + 4] === CODE;
      if (isCode) {
        // Metal lies as a hot strip until the pen comes by, and then stands up as its bit of a letter.
        const k = Math.min(letters - 1, Math.round(shape[s] * letters)) * 2;
        tx = code ? code[line][k] : PAGE.middle + (shape[s] - 0.5) * 4 * PAGE.letter;
        const isWritten = code && shape[s] < pen;
        ty = isWritten ? code[line][k + 1] : PAGE.bottom + (i % 5) * 0.004;
        own = isWritten ? 0.6 + 0.4 * Math.max(0, 1 - (pen - shape[s]) / 0.2) : 0.5;
        if (paused) own = 0.66;
      }
      if (isHammer) {
        const [gx, gy] = [tx - GRIP[0], ty - GRIP[1]];
        tx = GRIP[0] + gx * hc + gy * hs;
        ty = GRIP[1] - gx * hs + gy * hc;
      }
      if (paused || isStart) {
        at[k3] = tx; at[k3 + 1] = ty; at[k3 + 2] = tz;
        off[j] = off[j + 1] = heat[i] = 0;
      } else {
        // The hammer and the agents keep up with their own way once their dots have found their place.
        const isHome = (isHammer || isRing || isSword) && Math.abs(tx - at[k3]) + Math.abs(ty - at[k3 + 1]) < 0.3;
        const ease = isHome ? 0.8 : isCode && shown > 0.9 ? Math.min(1, 0.2 * t) : 1 - (1 - pace[i]) ** t;
        at[k3] += (tx - at[k3]) * ease;
        at[k3 + 1] += (ty - at[k3 + 1]) * ease;
        at[k3 + 2] += (tz - at[k3 + 2]) * ease;
      }
      // Steel that is always hot breathes, and a fire flickers.
      base[i] += (own - base[i]) * (paused ? 1 : Math.min(1, (isSword || isCode ? 0.12 : 0.04) * t));
      const glow = base[i] && !paused ? base[i] * (0.9 + 0.1 * Math.sin(clock * 0.004 + i)) : base[i];
      const x = at[k3], y = at[k3 + 1], z = at[k3 + 2];
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const y1 = y * cx - z1 * sx;
      const z2 = y * sx + z1 * cx;
      const near = F / (F - z2);
      let px = middleX + x1 * scale * near;
      let py = middleY - y1 * scale * near;
      if (!paused) {
        const dx = px + off[j] - pointer.x;
        const dy = py + off[j + 1] - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < reach * reach && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const close = 1 - d / reach;
          vel[j] += (dx / d) * close * push * t;
          vel[j + 1] += (dy / d) * close * push * t;
          heat[i] = Math.min(1, heat[i] + close * (0.012 + pointer.speed * 0.0028) * t);
        }
        for (const hit of isHammer || (isSword && !sword.isOnSword(i)) ? [] : hits) {
          const hx = px - hit.x;
          const hy = py - hit.y;
          const d = Math.hypot(hx, hy) || 1;
          const range = scale * (isSword ? 0.26 : isWords ? 0.6 : 0.95);
          if (d > range) continue;
          const close = (1 - d / range) ** 2;
          // Steel on the way to a sword gives way, and does not fly apart.
          const kick = close * (6 + Math.random() * 9) * hit.power * (isSword ? 0.3 : 1);
          vel[j] += (hx / d) * kick;
          vel[j + 1] += (hy / d) * kick + close * 3 * hit.power * (isSword ? 0.7 : 1);
          heat[i] = Math.min(1, heat[i] + close * 1.5 * hit.power);
        }
        vel[j] = (vel[j] - off[j] * 0.042 * t) * drag;
        vel[j + 1] = (vel[j + 1] - off[j + 1] * 0.042 * t) * drag;
        off[j] += vel[j] * t;
        off[j + 1] += vel[j + 1] * t;
        heat[i] *= cooling;
        px += off[j];
        py += off[j + 1];
      }
      const depth = Math.max(0, Math.min(1, (z2 + 0.7) / 1.4));
      const o = i * FLOATS;
      points[o] = px;
      points[o + 1] = py;
      const warm = Math.max(glow, heat[i]);
      points[o + 2] = (1.25 + depth * 0.85 + warm * 1.1) * (isWords ? grain : isCode ? 0.8 : 1);
      if (isSword) light[i] += (spot[4] - light[i]) * (paused || isStart ? 1 : Math.min(1, 0.1 * t));
      const bright = isSword ? light[i] : 0.24 + depth * depth * 0.66 + (isHammer ? 0.22 : isWords ? 0.58 : isCode ? 0.4 : 0);
      points[o + 3] = bright * shown;
      points[o + 4] = (isDone && heat[i] < 0.2 ? -2 * base[i] : isSword ? warm * Math.min(1, light[i] * 2.5) : warm) * shown;
    }
    pointer.speed *= 0.86 ** t;

    let flying = 0;
    for (const spark of sparks) {
      if (spark.life <= 0) continue;
      spark.vy += 0.34 * t;
      spark.vx *= 0.985 ** t;
      spark.x += spark.vx * t;
      spark.y += spark.vy * t;
      spark.life -= spark.fade * t;
      const o = flying++ * 2 * FLOATS;
      const life = Math.max(0, spark.life);
      streaks.set([spark.x, spark.y, 1, life, 0.3 + life * 0.7, spark.x - spark.vx * 1.5, spark.y - spark.vy * 1.5, 1, 0, 0.2], o);
    }

    // Embers rise from what burns.
    let glowing = 0;
    if (!paused)
      for (const ember of embers) {
        if (ember.life <= 0) {
          if (!HOT[name] || shown < 0.5 || Math.random() > 0.02 * t) continue;
          const [x, y] = project(...HOT[name]());
          Object.assign(ember, { life: 1, x, y, drift: (Math.random() - 0.5) * 0.5, rise: 0.5 + Math.random() * 1.1, phase: Math.random() * 6 });
        }
        ember.life -= 0.0045 * t;
        ember.x += (ember.drift + Math.sin(clock * 0.002 + ember.phase) * 0.35) * t;
        ember.y -= ember.rise * t;
        const life = Math.max(0, ember.life);
        const flicker = 0.7 + 0.3 * Math.sin(clock * 0.012 + ember.phase * 5);
        glows.set([ember.x, ember.y, 1.4 + life * 1.6, life * 0.75 * flicker, life * 0.8 * flicker], glowing++ * FLOATS);
      }

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uScreen, width, tall);
    gl.uniform1f(uTop, canvasTop);
    gl.uniform1f(uDpr, dpr);
    if (shown > 0.01) draw(pointBuffer, points, gl.POINTS, n);
    if (flying) draw(sparkBuffer, streaks.subarray(0, flying * 2 * FLOATS), gl.LINES, flying * 2);
    if (glowing) draw(emberBuffer, glows.subarray(0, glowing * FLOATS), gl.POINTS, glowing);
    for (const listener of listeners) listener(slot, project, orbit, reachOut);

    // A still picture is drawn again only when something asks, and nothing is drawn while no shape shows.
    if (!paused && (found || flying || glowing || shown > 0.01)) wake();
    else last = 0;
  }

  const listeners = [];
  function wake() {
    if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
  }

  addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    pointer.speed = Math.min(40, pointer.speed + Math.hypot(event.movementX, event.movementY) * 0.35);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.seen = performance.now();
    wake();
  }, { passive: true });
  document.addEventListener('mouseleave', () => (pointer.x = pointer.y = -1e4));
  addEventListener('click', (event) => {
    if (event.target.closest('a, button, input, label, summary, pre, [role="tab"]') || getSelection()?.toString()) return;
    const box = slot.getBoundingClientRect();
    const inSlot = event.clientX > box.left && event.clientX < box.right && event.clientY > box.top && event.clientY < box.bottom;
    if (!inSlot || shown < 0.3) return;
    if (slot.dataset.shape === 'anvil' && !paused) hammer();
    else strike(event.clientX, event.clientY, 0.8);
  });
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', wake);
  document.addEventListener('visibilitychange', () => { last = 0; wake(); });
  const setPaused = (value) => {
    paused = value;
    last = 0;
    wake();
  };
  still.addEventListener('change', () => setPaused(still.matches));
  wake();

  return {
    /** Melts the ring; MELT ms later it bursts out as what its slot says by then. */
    reforge: () => {
      melting = 0;
      wake();
    },
    sparks: (x, y, power) => {
      if (paused) return;
      throwSparks(x, y, power);
      wake();
    },
    strike,
    /** `tell` says which step the ticket is in, and how much of it is done, 0 to 1. */
    setWork: (tell) => (workNow = tell),
    wake,
    setPaused,
    isPaused: () => paused,
    onFrame: (listener) => listeners.push(listener),
  };
}
