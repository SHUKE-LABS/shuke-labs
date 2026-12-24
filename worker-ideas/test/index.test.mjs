import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const QUEUE_HEADING = '<h1>Your idea is in the review queue</h1>';

// Models the one D1 statement the public receipt route uses.
class FakeD1 {
  constructor(rows) {
    this.rows = new Map(rows.map((row) => [row.id, row]));
  }

  prepare(sql) {
    assert.equal(sql, 'SELECT * FROM submissions WHERE id = ?');
    return { bind: (id) => ({ first: async () => this.rows.get(id) ?? null }) };
  }
}

function submission(overrides = {}) {
  return {
    id: 'idea-1',
    created_at: '2026-01-01T00:00:00.000Z',
    ip_hash: 'ip-hash',
    input: 'Add a dark mode',
    input_hash: 'input-hash',
    status: 'pending',
    quota_state: 'ip 1/5, global 1/200',
    security_verdict: null,
    scope_reason: null,
    decision: null,
    authored_reason: null,
    ...overrides,
  };
}

function getReceipt(path, rows = []) {
  return worker.fetch(new Request(`https://ideas.shukelabs.com/idea/${path}`), {
    DB: new FakeD1(rows),
  });
}

async function receiptBody(overrides) {
  const res = await getReceipt('idea-1', [submission(overrides)]);
  assert.equal(res.status, 200);
  return res.text();
}

test('receipt: a pending idea is in the review queue', async () => {
  const body = await receiptBody();
  assert.ok(body.includes(QUEUE_HEADING));
  assert.match(body, /it fills in as the review runs/);
});

test('receipt: a deferred idea is still in the review queue', async () => {
  const body = await receiptBody({ decision: 'deferred', authored_reason: 'Try later.' });
  assert.ok(body.includes(QUEUE_HEADING));
  assert.match(body, /Try later\./);
});

for (const [status, heading] of [
  ['accepted', '<h1>Your idea was accepted</h1>'],
  ['rejected', '<h1>Your idea was not accepted</h1>'],
]) {
  test(`receipt: ${status} status states that result`, async () => {
    const body = await receiptBody({
      status,
      decision: status,
      security_verdict: 'benign',
      scope_reason: 'in scope',
      authored_reason: 'Because.',
    });
    assert.ok(body.includes(heading));
    assert.doesNotMatch(body, /in the review queue/);
    assert.doesNotMatch(body, /fills in as the review runs/);
  });
}

test('receipt: an undecodable id gets the same 404 as an unknown id', async () => {
  const unknown = await getReceipt('does-not-exist');
  const undecodable = await getReceipt('%E0%A4%A');
  assert.equal(unknown.status, 404);
  assert.equal(undecodable.status, 404);
  assert.equal(await undecodable.text(), await unknown.text());
});
