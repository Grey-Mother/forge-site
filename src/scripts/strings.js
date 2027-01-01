// The hairlines between sections are strings: the mouse plucks them as it crosses.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const lines = [...document.querySelectorAll('[data-string]')].map((element) => ({
  element,
  path: element.querySelector('path'),
  pull: 0,
  speed: 0,
  x: 0.5,
  held: false,
}));
const REACH = 34;
let raf = 0;
let previous;

function frame() {
  raf = 0;
  for (const line of lines) {
    if (!line.held) {
      line.speed = (line.speed - line.pull * 0.34) * 0.93;
      line.pull += line.speed;
    }
    const isResting = Math.abs(line.pull) < 0.05 && Math.abs(line.speed) < 0.05;
    if (isResting) line.pull = line.speed = 0;
    const width = line.element.clientWidth;
    const x = line.x * width;
    line.path.setAttribute('d', `M0 40 Q${x} ${40 + line.pull * 2} ${width} 40`);
    line.element.style.setProperty('--glow', Math.min(1, Math.abs(line.pull) / 16).toFixed(3));
    if (!isResting && !line.held) raf ||= requestAnimationFrame(frame);
  }
}

addEventListener('pointermove', (event) => {
  if (event.pointerType === 'touch' || document.documentElement.classList.contains('is-paused') || still.matches) return;
  for (const line of lines) {
    const box = line.element.getBoundingClientRect();
    const dy = event.clientY - (box.top + 40);
    const crossed = previous !== undefined && Math.sign(previous - box.top - 40) !== Math.sign(dy);
    // Caught when the mouse crosses it, and let go once it is pulled too far.
    if (crossed && !line.held) line.held = true;
    if (!line.held) continue;
    line.x = (event.clientX - box.left) / box.width;
    line.pull = Math.max(-REACH, Math.min(REACH, dy));
    if (Math.abs(dy) >= REACH) line.held = false;
    raf ||= requestAnimationFrame(frame);
  }
  previous = event.clientY;
}, { passive: true });
document.addEventListener('mouseleave', () => {
  previous = undefined;
  for (const line of lines) line.held = false;
  raf ||= requestAnimationFrame(frame);
});
addEventListener('scroll', () => { previous = undefined; }, { passive: true });
addEventListener('resize', () => { raf ||= requestAnimationFrame(frame); });
frame();
