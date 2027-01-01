// The live board's story: the same scroll position always shows the same board, so it also runs backwards.
export const COLUMNS = ['Backlog', 'Plan', 'Build', 'Review', 'Done'];
/** What a card's last line says; `kind` picks its look: a person's turn, an agent at work, or waiting. */
export const STATES = {
  backlog: { column: 0 },
  planning: { column: 1, kind: 'agent', text: 'Planning…' },
  plan: { column: 1, kind: 'ask', text: 'Review plan' },
  building: { column: 2, kind: 'agent', text: 'Building…' },
  checks: { column: 2, kind: 'wait', text: 'Waiting for checks' },
  reviewing: { column: 3, kind: 'agent', text: 'Reviewing…' },
  code: { column: 3, kind: 'ask', text: 'Approve code' },
  done: { column: 4, kind: 'done', text: 'Merged' },
};
export const CARDS = [
  { id: 24, title: 'Round taxes the same way everywhere', risk: 'R3', who: 'L', state: 'backlog' },
  { id: 23, title: 'Show stock per shop on the product page', risk: 'R1', who: 'M', state: 'backlog' },
  { id: 22, title: 'Show delivery times in the customer’s time zone', risk: 'R1', who: 'M', state: 'backlog' },
  { id: 21, title: 'Log out all devices at once', risk: 'R2', who: 'N', state: 'backlog' },
  { id: 8, title: 'Import products from a spreadsheet', risk: 'R2', who: 'M', state: 'planning' },
  { id: 3, title: 'Send a receipt by email after a refund', risk: 'R2', who: 'N', state: 'plan' },
  { id: 17, title: 'Sign in with a passkey', risk: 'R3', who: 'M', state: 'building' },
  { id: 20, title: 'Alert when the queue is older than a minute', risk: 'R1', who: 'N', state: 'checks' },
  { id: 19, title: 'Gift cards at checkout', risk: 'R2', who: 'L', state: 'building' },
  { id: 4, title: 'Keep the basket when someone signs in', risk: 'R2', who: 'L', state: 'reviewing' },
  { id: 13, title: 'Let people save a basket for later', risk: 'R2', who: 'N', state: 'code' },
  { id: 6, title: 'Stop double charges when a payment is retried', risk: 'R3', who: 'N', state: 'done' },
  { id: 2, title: 'Let support resend an order email', risk: 'R1', who: 'M', state: 'done' },
];
export const MOVES = [
  [8, 'plan'], [20, 'reviewing'], [4, 'code'], [24, 'planning'], [13, 'done'], [17, 'checks'],
  [3, 'building'], [20, 'code'], [4, 'done'], [23, 'planning'], [17, 'reviewing'], [8, 'building'],
];

/** Each card's state, column and row after the first `count` moves. A card that changes column lands on top. */
export function boardAt(count) {
  const cards = CARDS.map(({ id, state }) => ({ id, state }));
  const columns = COLUMNS.map((_, column) => cards.filter(({ state }) => STATES[state].column === column));
  for (const [id, state] of MOVES.slice(0, count)) {
    const card = cards.find((one) => one.id === id);
    const from = STATES[card.state].column;
    const to = STATES[state].column;
    card.state = state;
    if (from === to) continue;
    columns[from].splice(columns[from].indexOf(card), 1);
    columns[to].unshift(card);
  }
  return cards.map(({ id, state }) => {
    const { column } = STATES[state];
    return { id, state, column, row: columns[column].findIndex((one) => one.id === id) };
  });
}
