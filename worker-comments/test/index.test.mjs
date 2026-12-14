import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { cleanupExpired } from '../src/index.js';

class FakeStatement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  first() {
    return this.db.first(this.sql, this.values);
  }

  all() {
    return this.db.all(this.sql, this.values);
  }

  run() {
    return this.db.run(this.sql, this.values);
  }
}

// This fake models the small D1 statement surface used by the Worker. In
// particular, the rate-limit UPSERT is implemented as one operation with the
// same cap condition as SQLite's ON CONFLICT ... WHERE branch, rather than as
// a test-only read followed by a write.
class FakeD1 {
  constructor() {
    this.comments = new Map();
    this.rates = new Map();
    this.logs = new Map();
    this.statements = [];
  }

  prepare(sql) {
    this.statements.push(sql);
    return new FakeStatement(this, sql);
  }

  first(sql, values) {
    if (sql.startsWith('INSERT INTO rate_limits')) {
      const [scope, hour, limit] = values;
      const key = `${scope}|${hour}`;
      const current = this.rates.get(key) || 0;
      if (current >= limit) return null;
      const count = current + 1;
      this.rates.set(key, count);
      return { count };
    }

    if (sql.startsWith('SELECT comment_id, slug, reason, deleted_at')) {
      const row = this.logs.get(values[0]);
      return row ? { ...row } : null;
    }

    throw new Error(`Unhandled first SQL: ${sql}`);
  }

  all(sql, values) {
    if (
      sql.startsWith('SELECT id, slug, created_at, display_name, body FROM comments') &&
      sql.includes('WHERE slug = ?')
    ) {
      const rows = [...this.comments.values()]
        .filter((row) => row.slug === values[0] && (
          !sql.includes('AND deleted_at IS NULL') || row.deleted_at == null
        ))
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      return { results: rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        created_at: row.created_at,
        display_name: row.display_name,
        body: row.body,
      })) };
    }

    if (sql.includes('WHERE deleted_at IS NULL AND handled_at IS NULL')) {
      return {
        results: [...this.comments.values()]
          .filter((row) => row.deleted_at == null && row.handled_at == null)
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((row) => ({
            id: row.id,
            slug: row.slug,
            created_at: row.created_at,
            display_name: row.display_name,
            app_version: row.app_version ?? null,
            body: row.body,
          })),
      };
    }

    if (sql.includes('WHERE deleted_at IS NULL AND handled_at IS NOT NULL')) {
      return {
        results: [...this.comments.values()]
          .filter((row) => row.deleted_at == null && row.handled_at != null)
          .sort((a, b) => b.handled_at.localeCompare(a.handled_at))
          .map((row) => ({ ...row })),
      };
    }

    if (sql.includes('WHERE deleted_at IS NOT NULL')) {
      return {
        results: [...this.comments.values()]
          .filter((row) => row.deleted_at != null)
          .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at))
          .map((row) => ({ ...row })),
      };
    }

    if (sql.startsWith('SELECT comment_id, slug, reason, deleted_at FROM moderation_log')) {
      return {
        results: [...this.logs.values()]
          .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at))
          .map((row) => ({ ...row })),
      };
    }

    throw new Error(`Unhandled all SQL: ${sql}`);
  }

  run(sql, values) {
    if (sql.startsWith('INSERT INTO comments')) {
      const [id, slug, createdAt, displayName, appVersion, body] = values;
      this.comments.set(id, {
        id,
        slug,
        created_at: createdAt,
        display_name: displayName,
        app_version: appVersion,
        body,
        handled_at: null,
        issue_url: null,
        deleted_at: null,
        deleted_reason: null,
      });
      return { meta: { changes: 1 } };
    }

    if (sql.startsWith('UPDATE comments SET deleted_at')) {
      const [deletedAt, deletedReason, id] = values;
      const row = this.comments.get(id);
      if (!row || row.deleted_at != null) return { meta: { changes: 0 } };
      row.deleted_at = deletedAt;
      row.deleted_reason = deletedReason;
      return { meta: { changes: 1 } };
    }

    if (sql.startsWith('UPDATE comments SET handled_at')) {
      const [handledAt, issueUrl, id] = values;
      const row = this.comments.get(id);
      if (!row || row.deleted_at != null || row.handled_at != null) return { meta: { changes: 0 } };
      row.handled_at = handledAt;
      row.issue_url = issueUrl;
      return { meta: { changes: 1 } };
    }

    if (sql.startsWith('INSERT INTO moderation_log')) {
      const [reason, deletedAt, id] = values;
      const row = this.comments.get(id);
      if (!row || row.deleted_at != null || this.logs.has(id)) return { meta: { changes: 0 } };
      this.logs.set(id, {
        comment_id: row.id,
        slug: row.slug,
        reason,
        deleted_at: deletedAt,
      });
      return { meta: { changes: 1 } };
    }

    if (sql === 'DELETE FROM comments WHERE deleted_at IS NOT NULL AND deleted_at <= ?') {
      let changes = 0;
      for (const [id, row] of this.comments) {
        if (row.deleted_at != null && row.deleted_at <= values[0]) {
          this.comments.delete(id);
          changes += 1;
        }
      }
      return { meta: { changes } };
    }

    if (sql === 'DELETE FROM rate_limits WHERE hour < ?') {
      let changes = 0;
      for (const key of this.rates.keys()) {
        const hour = key.slice(key.indexOf('|') + 1);
        if (hour < values[0]) {
          this.rates.delete(key);
          changes += 1;
        }
      }
      return { meta: { changes } };
    }

    throw new Error(`Unhandled run SQL: ${sql}`);
  }

  async batch(statements) {
    const comments = new Map([...this.comments].map(([id, row]) => [id, { ...row }]));
    const rates = new Map(this.rates);
    const logs = new Map([...this.logs].map(([id, row]) => [id, { ...row }]));
    try {
      const results = [];
      for (const statement of statements) results.push(statement.run());
      return results;
    } catch (error) {
      this.comments = comments;
      this.rates = rates;
      this.logs = logs;
      throw error;
    }
  }
}

function environment() {
  return {
    DB: new FakeD1(),
    TURNSTILE_SECRET: 'turnstile-secret',
    INTERNAL_SECRET: 'moderator-secret',
  };
}

function makeRequest(path, options = {}) {
  return new Request(`https://comments.example${path}`, options);
}

function authHeaders() {
  return { Authorization: 'Bearer moderator-secret' };
}

async function jsonResponse(response) {
  return response.json();
}

async function withTurnstile(success, callback) {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return { json: async () => ({ success }) };
  };
  try {
    return await callback(() => calls);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function postComment(env, slug = 'ferry', ip = '203.0.113.4', body = 'A useful comment', appVersion) {
  const payload = {
    body,
    displayName: '<reader>',
    ...(appVersion === undefined ? {} : { appVersion }),
    turnstileToken: 'one-use-token',
  };
  return worker.fetch(
    makeRequest(`/comments/${slug}`, {
      method: 'POST',
      headers: {
        Origin: 'https://shukelabs.com',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': ip,
      },
      body: JSON.stringify(payload),
    }),
    env,
  );
}

test('a successful submit is immediately public and isolated by slug', async () => {
  const env = environment();
  const result = await withTurnstile(true, async (getCalls) => {
    const response = await postComment(env, 'ferry', '203.0.113.4', 'A useful comment', '  Ferry 1.2.3 (45)  ');
    assert.equal(response.status, 201);
    assert.equal(getCalls(), 1);
    return jsonResponse(response);
  });
  assert.equal(result.status, 'published');
  assert.equal([...env.DB.comments.values()][0].app_version, 'Ferry 1.2.3 (45)');

  const ferry = await worker.fetch(makeRequest('/comments/ferry'), env);
  const ferryBody = await jsonResponse(ferry);
  assert.deepEqual(ferryBody.comments.map((comment) => comment.body), ['A useful comment']);
  assert.equal(Object.hasOwn(ferryBody.comments[0], 'appVersion'), false);
  assert.equal(Object.hasOwn(ferryBody.comments[0], 'app_version'), false);
  const other = await worker.fetch(makeRequest('/comments/happynotes'), env);
  assert.deepEqual((await jsonResponse(other)).comments, []);
  assert.doesNotMatch(JSON.stringify(ferryBody), /ip_hash|handled_at|deleted_at|deleted_reason/);
});

test('empty or missing version stays compatible and overlong version is rejected', async () => {
  const env = environment();
  await withTurnstile(true, async () => {
    const empty = await postComment(env, 'ferry', '203.0.113.6', 'No version', '   ');
    assert.equal(empty.status, 201);
    const tooLong = await postComment(env, 'ferry', '203.0.113.7', 'Too long', 'v'.repeat(81));
    assert.equal(tooLong.status, 400);
  });
  assert.equal(env.DB.comments.size, 1);
  assert.equal([...env.DB.comments.values()][0].app_version, null);
});

test('moderation returns version context and treats old rows as not provided', async () => {
  const env = environment();
  await withTurnstile(true, async () => {
    assert.equal((await postComment(env, 'ferry', '192.0.2.3', 'Versioned', '1.0.0 (7)')).status, 201);
  });
  env.DB.comments.set('legacy', {
    id: 'legacy', slug: 'ferry', created_at: '2026-01-01T00:00:00.000Z',
    display_name: '', body: 'Legacy row', handled_at: null, issue_url: null,
    deleted_at: null, deleted_reason: null,
  });

  const listing = await worker.fetch(makeRequest('/internal/moderation', { headers: authHeaders() }), env);
  const listingBody = await jsonResponse(listing);
  assert.equal(listingBody.unhandled.find((comment) => comment.body === 'Versioned').appVersion, '1.0.0 (7)');
  assert.equal(listingBody.unhandled.find((comment) => comment.body === 'Legacy row').appVersion, null);

  const audit = await worker.fetch(makeRequest('/audit'), env);
  const auditSource = await audit.text();
  assert.match(auditSource, /App version\/build:/);
  assert.match(auditSource, /Not provided/);
});

test('Turnstile failure stores nothing and the fourth fixed-hour submit is rejected', async () => {
  const env = environment();
  await withTurnstile(false, async (getCalls) => {
    const response = await postComment(env);
    assert.equal(response.status, 403);
    assert.equal(getCalls(), 1);
  });
  assert.equal(env.DB.comments.size, 0);
  assert.equal(env.DB.rates.size, 0);

  await withTurnstile(true, async () => {
    const malformed = await postComment(env, 'ferry', '203.0.113.5', 'x'.repeat(2001));
    assert.equal(malformed.status, 400);
  });
  assert.equal(env.DB.comments.size, 0);
  assert.equal(env.DB.rates.size, 0);

  await withTurnstile(true, async () => {
    for (let i = 0; i < 3; i++) assert.equal((await postComment(env, 'ferry', '198.51.100.8', `comment ${i}`)).status, 201);
    const blocked = await postComment(env, 'ferry', '198.51.100.8', 'comment 4');
    assert.equal(blocked.status, 429);
    assert.match((await jsonResponse(blocked)).message, /Hourly/);
  });
  assert.equal(env.DB.comments.size, 3);
  assert.equal(env.DB.statements.filter((sql) => sql.startsWith('INSERT INTO rate_limits')).length, 4);
});

test('moderation can handle, delete, and open a stable deletion record', async () => {
  const env = environment();
  await withTurnstile(true, async () => {
    const first = await postComment(env, 'ferry', '192.0.2.1', 'A meaningful suggestion');
    const second = await postComment(env, 'newwords', '192.0.2.2', 'spam <b>text</b>');
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
  });

  const unauthorized = await worker.fetch(makeRequest('/internal/moderation'), env);
  assert.equal(unauthorized.status, 401);
  const listing = await worker.fetch(makeRequest('/internal/moderation', { headers: authHeaders() }), env);
  const listingBody = await jsonResponse(listing);
  assert.equal(listingBody.unhandled.length, 2);
  assert.equal(listingBody.unhandled[0].displayName, '<reader>');

  const firstId = listingBody.unhandled.find((comment) => comment.slug === 'ferry').id;
  const handled = await worker.fetch(makeRequest('/internal/handle', {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: firstId, issueUrl: 'https://github.com/SHUKE-LABS/shuke-labs/issues/999' }),
  }), env);
  assert.equal(handled.status, 200);
  const afterHandle = await worker.fetch(makeRequest('/internal/moderation', { headers: authHeaders() }), env);
  const afterHandleBody = await jsonResponse(afterHandle);
  assert.equal(afterHandleBody.unhandled.length, 1);
  assert.equal(afterHandleBody.handled[0].issueUrl, 'https://github.com/SHUKE-LABS/shuke-labs/issues/999');

  const secondId = afterHandleBody.unhandled[0].id;
  const deleted = await worker.fetch(makeRequest('/internal/delete', {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: secondId, reason: 'spam' }),
  }), env);
  const deletedBody = await jsonResponse(deleted);
  assert.equal(deleted.status, 200);
  assert.match(deletedBody.deletionUrl, new RegExp(`/audit/deletions/${secondId}$`));
  assert.equal(env.DB.comments.has(secondId), true);
  assert.equal(env.DB.comments.get(secondId).deleted_reason, 'spam');

  const publicComments = await worker.fetch(makeRequest('/comments/newwords'), env);
  assert.deepEqual((await jsonResponse(publicComments)).comments, []);
  const records = await worker.fetch(makeRequest('/internal/moderation', { headers: authHeaders() }), env);
  const recordsBody = await jsonResponse(records);
  assert.equal(recordsBody.unhandled.length, 0);
  assert.equal(recordsBody.handled.length, 1);
  assert.equal(recordsBody.removed.length, 1);
  assert.equal(recordsBody.removed[0].body, 'spam <b>text</b>');
  assert.equal(recordsBody.removed[0].deletedReason, 'spam');
  assert.equal(Object.hasOwn(recordsBody.deletions[0], 'deletedText'), false);
  assert.equal(Object.hasOwn(env.DB.logs.get(secondId), 'deleted_text'), false);

  const detail = await worker.fetch(makeRequest(`/internal/deletions/${secondId}`, { headers: authHeaders() }), env);
  assert.equal(detail.status, 200);
  const detailBody = await jsonResponse(detail);
  assert.equal(detailBody.deletion.reason, 'spam');
  assert.equal(Object.hasOwn(detailBody.deletion, 'deletedText'), false);
  const detailShell = await worker.fetch(makeRequest(`/audit/deletions/${encodeURIComponent(secondId)}`), env);
  assert.equal(detailShell.status, 200);
  assert.match(await detailShell.text(), /noindex/);

  const duplicateDelete = await worker.fetch(makeRequest('/internal/delete', {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: secondId, reason: 'spam again' }),
  }), env);
  assert.equal(duplicateDelete.status, 404);
});

test('scheduled cleanup removes only old removed comments and keeps tombstones', async () => {
  const env = environment();
  env.DB.comments.set('old', {
    id: 'old', slug: 'ferry', created_at: '2026-01-01T00:00:00.000Z',
    display_name: '', body: 'old', handled_at: null, issue_url: null,
    deleted_at: '2026-01-01T00:00:00.000Z', deleted_reason: 'spam',
  });
  env.DB.logs.set('old-deleted', {
    comment_id: 'old-deleted', slug: 'ferry', reason: 'spam',
    deleted_at: '2026-01-01T00:00:00.000Z',
  });
  env.DB.comments.set('fresh', {
    id: 'fresh', slug: 'ferry', created_at: '2026-01-15T00:00:00.000Z',
    display_name: '', body: 'fresh', handled_at: null, issue_url: null,
    deleted_at: '2026-01-15T00:00:00.000Z', deleted_reason: 'spam',
  });
  env.DB.comments.set('normal', {
    id: 'normal', slug: 'ferry', created_at: '2026-01-01T00:00:00.000Z',
    display_name: '', body: 'normal', handled_at: null, issue_url: null,
    deleted_at: null, deleted_reason: null,
  });
  env.DB.rates.set('ip:expired|2026-01-30T23', 3);
  env.DB.rates.set('ip:current|2026-02-01T00', 1);

  const result = await cleanupExpired(env, new Date('2026-02-01T00:00:00.000Z'));
  assert.deepEqual(result, { comments: 1, rateLimits: 1 });
  assert.equal(env.DB.comments.has('old'), false);
  assert.equal(env.DB.logs.has('old-deleted'), true);
  assert.equal(env.DB.comments.has('fresh'), true);
  assert.equal(env.DB.comments.has('normal'), true);
  assert.equal(env.DB.rates.has('ip:expired|2026-01-30T23'), false);
  assert.equal(env.DB.rates.has('ip:current|2026-02-01T00'), true);

  const publicComments = await worker.fetch(makeRequest('/comments/ferry'), env);
  assert.deepEqual((await jsonResponse(publicComments)).comments.map((comment) => comment.body), ['normal']);

  const tombstone = await worker.fetch(makeRequest('/internal/deletions/old-deleted', {
    headers: authHeaders(),
  }), env);
  assert.equal(tombstone.status, 200);
  assert.deepEqual((await jsonResponse(tombstone)).deletion, {
    commentId: 'old-deleted',
    slug: 'ferry',
    reason: 'spam',
    deletedAt: '2026-01-01T00:00:00.000Z',
  });
});

test('audit shell carries no persisted secret and escapes an untrusted record id', async () => {
  const page = await worker.fetch(makeRequest('/audit'), environment());
  assert.equal(page.headers.get('Cache-Control'), 'no-store');
  assert.equal(page.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  const source = await page.text();
  assert.doesNotMatch(source, /localStorage/);
  assert.doesNotMatch(source, /deletedText/);
  const detail = await worker.fetch(makeRequest('/audit/deletions/%3Cscript%3E'), environment());
  const detailSource = await detail.text();
  assert.match(detailSource, /data-record-id="&lt;script&gt;"/);
  assert.doesNotMatch(detailSource, /data-record-id="<script>/);
});
