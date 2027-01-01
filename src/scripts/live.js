// The board plays its moves by itself while it is on the screen, one at a time and at one pace:
// scrolling neither hurries it nor stops it.
import { CARDS, COLUMNS, MOVES, STATES, boardAt } from './board.js';

/** The time from one move to the next, and for the finished board before it starts again, in ms. */
const BEAT = 3000;
const REST = 4000;
/** The last move in words. */
const SAYS = { plan: 'Its plan waits for a person', planning: 'An agent starts on the plan', building: 'Plan approved, an agent builds it', checks: 'Built, and the checks run', reviewing: 'Checks passed, a new agent reviews it', code: 'Reviewed, a person has the last word', done: 'Approved and merged' };

export function startLive(section, dots) {
  const view = section.querySelector('.live-view');
  const track = section.querySelector('.live-track');
  const cards = new Map([...section.querySelectorAll('.card')].map((card) => [Number(card.dataset.id), card]));
  const counts = [...section.querySelectorAll('[data-count]')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 760px)');
  const [nowTitle, nowText] = section.querySelector('.live-now').children;
  let shown = 0;
  let timer = 0;

  function show(count) {
    const isForward = count > shown;
    shown = count;
    const board = boardAt(count);
    const moved = count ? MOVES[count - 1][0] : 0;
    for (const { id, state, column, row } of board) {
      const card = cards.get(id);
      const isNewColumn = card.style.getPropertyValue('--col') !== String(column);
      card.style.setProperty('--col', column);
      card.style.setProperty('--row', row);
      card.dataset.kind = STATES[state].kind ?? '';
      card.querySelector('.card-state').textContent = STATES[state].text ?? '';
      card.classList.toggle('is-hot', id === moved);
      if (isNewColumn && isForward && !phone.matches)
        setTimeout(() => {
          const box = card.getBoundingClientRect();
          if (box.bottom > 0 && box.top < innerHeight) dots?.sparks(box.left + box.width / 2, box.top, 0.5);
        }, 1700);
    }
    counts.forEach((element, column) => { element.textContent = board.filter((card) => card.column === column).length; });
    if (count) {
      nowTitle.textContent = CARDS.find(({ id }) => id === moved).title;
      nowText.textContent = SAYS[MOVES[count - 1][1]];
    }
    follow(board.find(({ id }) => id === moved)?.column ?? 0);
  }
  /** On a narrow screen the board slides along with the card that moves. */
  function follow(column) {
    if (phone.matches) {
      track.style.transform = '';
      return;
    }
    const width = track.scrollWidth / COLUMNS.length;
    const most = Math.max(0, track.scrollWidth - view.clientWidth);
    track.style.transform = `translateX(${-Math.min(most, Math.max(0, (column + 0.5) * width - view.clientWidth / 2))}px)`;
  }
  const isStopped = () => document.documentElement.classList.contains('is-paused');
  function play() {
    timer = 0;
    if (!isPlaying) return;
    if (isStopped()) {
      timer = setTimeout(play, 500);
    } else if (shown < MOVES.length) {
      show(shown + 1);
      timer = setTimeout(play, shown < MOVES.length ? BEAT : REST);
    } else {
      // The board fades, goes back to its start unseen, and begins again.
      section.classList.add('is-over');
      timer = setTimeout(() => {
        show(0);
        section.classList.remove('is-over');
        timer = setTimeout(play, 1400);
      }, 600);
    }
  }
  let isPlaying = false;
  new IntersectionObserver(([entry]) => {
    isPlaying = entry.isIntersecting;
    if (isPlaying && !timer) timer = setTimeout(play, 700);
  }, { threshold: 0.25 }).observe(view);

  // A phone's address bar changes the height all the time; only a new width matters.
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return;
    width = innerWidth;
    show(shown);
  });
  // Without motion, one busy moment stands still.
  show(still.matches ? MOVES.length / 2 : 1);
}
