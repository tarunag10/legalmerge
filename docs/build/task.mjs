// Read-only handoff tool. No dependencies, network, progress writes or git actions.
import { URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const tasks = read('TASKS.json');
const cases = read('CASES.json');
const ids = new Set();
const examples = new Map();
const used = new Set();
for (const c of cases) {
  assert(/^[WDZSRLX][0-9]{2}$/.test(c.id) && !examples.has(c.id), c.id);
  assert(c.given?.trim() && c.expect?.trim() && c.critical === true, c.id);
  examples.set(c.id, c);
}
for (const t of tasks) {
  assert(/^B[0-9]{2}$/.test(t.id) && !ids.has(t.id), t.id);
  for (const dep of t.requires)
    assert(ids.has(dep), t.id + ' missing or forward dependency ' + dep);
  for (const field of ['title', 'review', 'rollback']) assert(t[field]?.trim(), t.id);
  for (const field of ['files', 'steps', 'accept', 'cases']) {
    assert(t[field].length && t[field].every((value) => value.trim()), t.id);
  }
  for (const id of t.cases) {
    assert(examples.has(id), id);
    used.add(id);
  }
  ids.add(t.id);
}
assert.equal(used.size, examples.size, 'Unassigned examples');
const [id, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0, 'Give one task ID');
if (!id || id === '--check') {
  console.log(
    tasks.length,
    'tasks and',
    cases.length,
    'case specifications validated. No product tests run.',
  );
  if (!id)
    for (const t of tasks)
      console.log(t.id, t.title, '| requires', t.requires.join(', ') || 'baseline');
} else {
  const t = tasks.find((item) => item.id === id);
  assert(t, 'Unknown task ID');
  console.log('Read docs/build/README.md and CONTRACTS.md. Follow the selected task only.');
  console.log(
    'Verify accepted prerequisites against the checkout. No completion state is inferred.',
  );
  console.log(JSON.stringify({ ...t, cases: t.cases.map((key) => examples.get(key)) }, null, 2));
}
