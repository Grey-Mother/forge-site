import assert from 'node:assert/strict';
import { CARDS, MOVES, boardAt } from '../src/scripts/board.js';

// The story must be one Forge could tell: no skipped step, and a plan approval only from R2 up.
const WAY = ['backlog', 'planning', 'plan', 'building', 'checks', 'reviewing', 'code', 'done'];
const now = new Map(CARDS.map(({ id, state }) => [id, state]));
for (const [id, state] of MOVES) {
  const { risk } = CARDS.find((card) => card.id === id);
  const way = WAY.filter((step) => step !== 'plan' || risk === 'R2' || risk === 'R3');
  assert.equal(way.indexOf(state), way.indexOf(now.get(id)) + 1, `GM-${id}: ${now.get(id)} to ${state}`);
  now.set(id, state);
}
for (let count = 0; count <= MOVES.length; count++) {
  const places = boardAt(count).map(({ column, row }) => `${column}:${row}`);
  assert.equal(new Set(places).size, CARDS.length, `two cards in one place after ${count} moves`);
}
console.log('The live board tells a true story.');
