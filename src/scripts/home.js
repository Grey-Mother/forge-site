import { startDots, MELT } from './dots.js';
import { agentAt } from './shapes.js';
import { startLive } from './live.js';
import './strings.js';

const $ = (id) => document.getElementById(id);
const dots = startDots($('dots'));
startLive($('live'), dots);

// ---- Motion: everyone can stop it, and it starts stopped for those who asked their computer for less ----
const pause = $('pause');
const still = matchMedia('(prefers-reduced-motion: reduce)');
let isPaused = still.matches;
function setPaused(value) {
  isPaused = value;
  pause.textContent = value ? 'Play motion' : 'Pause motion';
  document.documentElement.classList.toggle('is-paused', value);
  dots?.setPaused(value);
  walk();
}
pause.addEventListener('click', () => setPaused(!isPaused));
still.addEventListener('change', () => setPaused(still.matches));

// ---- Tabs, by mouse and by arrow keys ----
function tabs(list, onPick) {
  const all = [...list.querySelectorAll('[role="tab"]')];
  const pick = (tab) => {
    for (const other of all) {
      const isPicked = other === tab;
      other.setAttribute('aria-selected', String(isPicked));
      other.tabIndex = isPicked ? 0 : -1;
      $(other.getAttribute('aria-controls')).hidden = !isPicked;
    }
    onPick?.(tab);
  };
  list.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) pick(tab);
  });
  list.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    next.focus();
    pick(next);
  });
}

const ring = $('ring');
let labels = [];
function label(tab) {
  ring.dataset.shape = tab.dataset.ring;
  $('ring-name').textContent = `${tab.textContent} loop`;
  labels.forEach(({ element }) => element.remove());
  const names = [...$(tab.getAttribute('aria-controls')).querySelectorAll('dt')].map((name) => name.textContent);
  labels = names.map((name, i) => {
    const element = document.createElement('span');
    element.textContent = name;
    ring.append(element);
    return { element, at: agentAt(i, names.length), drop: i ? 0.14 : 0.21, half: element.offsetWidth / 2 };
  });
  dots?.wake();
}
let swap = 0;
/** The next station comes out of the fire: the ring melts, and the names change at the blow. */
function turnTo(tab) {
  clearTimeout(swap);
  if (!dots || dots.isPaused()) return label(tab);
  dots.reforge();
  swap = setTimeout(() => label(tab), MELT);
}
tabs(document.querySelector('.agents [role="tablist"]'), turnTo);
label(document.querySelector('.agents [role="tab"]'));
dots?.onFrame((slot, project, orbit, reachOut) => {
  if (slot !== ring) return;
  const box = ring.getBoundingClientRect();
  const [c, s] = [Math.cos(orbit) * reachOut, Math.sin(orbit) * reachOut];
  ring.style.setProperty('--out', reachOut);
  for (const { element, at, drop, half } of labels) {
    const [x, y] = project(at[0] * c - at[1] * s, at[0] * s + at[1] * c - drop, 0);
    // A name stays inside its column while its agent goes round the side.
    const inside = Math.max(half, Math.min(box.width - half, x - box.left));
    element.style.transform = `translate(${inside}px, ${y - box.top}px) translate(-50%, 0)`;
  }
});

tabs(document.querySelector('.run [role="tablist"]'), (tab) => {
  $('run-shape').dataset.shape = tab.dataset.run;
  dots?.wake();
});

/** The steps that pass by themselves, and for how long each one burns, in ms. */
const STAYS = { plan: 5200, build: 5600, checks: 3600, review: 4400, merged: 3200 };

// ---- The ticket's way: heat burns along a bar, which the gates of its risk cut apart ----
const { steps, risks } = JSON.parse($('flow').textContent);
const bar = $('bar');
const stage = $('stage');
const act = $('now-act');
const back = $('now-back');
const GATES = { R0: [], R1: ['code_review'], R2: ['plan_approval', 'code_review'], R3: ['plan_approval', 'code_review'] };
let way = [];
let here = 0;
let timer = 0;
let isSeen = false;

// Over the bar, the dots forge the ticket as a sword, as far as the heat in the bar has come.
const smith = $('smith');
dots?.setWork(() => {
  const now = bar.querySelector('.is-here');
  const metal = now.querySelector('.metal').getBoundingClientRect();
  const heat = now.querySelector('.heat').getBoundingClientRect();
  const isTimed = STAYS[now.dataset.step] && !isPaused;
  return { step: now.dataset.step, p: isTimed ? Math.max(0, Math.min(1, (heat.right - metal.left) / metal.width)) : 1 };
});

function show() {
  const step = way[here];
  for (const item of bar.children) {
    const index = way.findIndex(({ id }) => id === item.dataset.step);
    item.classList.toggle('is-off', index < 0);
    item.classList.toggle('is-past', index >= 0 && index < here);
    item.classList.toggle('is-here', index === here);
    if (index === here) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    item.style.setProperty('--stay', `${STAYS[item.dataset.step] ?? 0}ms`);
  }
  stage.dataset.step = step.id;
  for (const made of stage.querySelectorAll('[data-show]')) made.hidden = made.dataset.show !== step.show;
  $('now-name').textContent = step.name;
  $('now-text').textContent = ('again' in stage.dataset && step.again) || step.say;
}
/** Agents move on by themselves; a gate waits for its person for as long as it takes. */
function walk() {
  clearTimeout(timer);
  const { id, kind, act: says, back: returns } = way[here];
  const stay = STAYS[id];
  const isRunning = Boolean(isSeen && stay && !isPaused);
  bar.classList.toggle('is-running', isRunning);
  // With motion stopped nothing moves on by itself, so every step gets a button.
  act.hidden = Boolean(stay) && !isPaused;
  act.textContent = says ?? (stay ? 'Next step' : 'Send another ticket');
  act.classList.toggle('ask', kind === 'gate');
  back.hidden = !returns || 'again' in stage.dataset;
  if (!isRunning) return;
  timer = setTimeout(() => go(here + 1), stay);
}
function go(index) {
  const isBack = index <= here;
  here = index;
  // A burn that was still on its way ends here, and steel that goes back into the fire starts cold.
  bar.classList.remove('is-running');
  bar.classList.add('is-cold');
  if (isBack) stage.querySelectorAll('[data-show]').forEach((made) => (made.hidden = true));
  show();
  bar.getBoundingClientRect();
  bar.classList.remove('is-cold');
  dots?.wake();
  walk();
}
function start(risk) {
  way = steps.filter(({ id, kind }) => kind !== 'gate' || GATES[risk].includes(id));
  delete stage.dataset.again;
  $('risk-text').textContent = risks.find(({ id }) => id === risk).text;
  go(0);
}
act.addEventListener('click', () => {
  if (here + 1 < way.length) go(here + 1);
  else start(document.querySelector('.risks input:checked').value);
  // The button goes away while agents work; the keyboard stays at the step.
  if (act.hidden) bar.querySelector('.is-here button').focus({ preventScroll: true });
});
back.addEventListener('click', () => {
  stage.dataset.again = '';
  go(0);
  bar.querySelector('.is-here button').focus({ preventScroll: true });
});
bar.addEventListener('click', (event) => {
  const index = way.findIndex(({ id }) => id === event.target.closest('li')?.dataset.step);
  if (index < 0) return;
  go(index);
});
document.querySelector('.risks').addEventListener('change', (event) => start(event.target.value));
new IntersectionObserver(([entry]) => {
  if (isSeen === entry.isIntersecting) return;
  isSeen = entry.isIntersecting;
  walk();
}, { threshold: 0.5 }).observe(smith);
start(document.querySelector('.risks input:checked').value);

// ---- Steel warms up where the mouse is: hairlines, headlines and buttons ----
const lit = [...document.querySelectorAll('.lit, .metal, .home main :is(h1, h2, .button)')];
addEventListener('pointermove', (event) => {
  for (const element of lit) {
    const box = element.getBoundingClientRect();
    if (box.bottom < -200 || box.top > innerHeight + 200) continue;
    element.style.setProperty('--mx', `${event.clientX - box.left}px`);
    element.style.setProperty('--my', `${event.clientY - box.top}px`);
  }
}, { passive: true });
// A finger leaves no mouse behind: what it warmed cools when it lifts, or when it turns into a scroll.
const cool = ({ pointerType }) => {
  if (pointerType !== 'touch') return;
  for (const { style } of lit) ['--mx', '--my'].forEach((name) => style.removeProperty(name));
};
addEventListener('pointerup', cool);
addEventListener('pointercancel', cool);

setPaused(isPaused);
