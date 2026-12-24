import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';

const PROD = 'https://shukelabs.com';
const BETA = 'https://beta.shukelabs.com';
const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const BLOG_DIR = new URL('../../src/content/blog/', import.meta.url);

// The D1 calls the Worker makes, over a real SQLite database with the real
// schema, so the upsert and its (env, slug) key are executed.
function likeDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA);
  return {
    prepare: (sql) => ({
      bind: (...values) => ({
        first: async () => sqlite.prepare(sql).get(...values) ?? null,
      }),
    }),
  };
}

const untouchableDb = {
  prepare() {
    throw new Error('the database must not be called');
  },
};

function send(DB, method, slug, origin = PROD) {
  const headers = origin ? { Origin: origin } : {};
  return worker.fetch(
    new Request(`https://like.shukelabs.com/like/${slug}`, { method, headers }),
    { DB },
  );
}

async function count(DB, method, slug, origin) {
  const res = await send(DB, method, slug, origin);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.slug, slug);
  return body.count;
}

for (const method of ['GET', 'POST']) {
  for (const [name, slug] of [
    ['a malformed percent-encoding', '%E0%A4%A'],
    ['an uppercase slug', 'Manifesto'],
    ['a non-ASCII slug', encodeURIComponent('宣言')],
    ['a 101-character slug', 'a'.repeat(101)],
  ]) {
    test(`${method}: ${name} is a 404 that never reaches the database`, async () => {
      const res = await send(untouchableDb, method, slug);
      assert.equal(res.status, 404);
    });
  }

  for (const [name, origin] of [
    ['an unknown', 'https://example.com'],
    ['a missing', null],
  ]) {
    test(`${method}: ${name} Origin is a 403 that never reaches the database`, async () => {
      const res = await send(untouchableDb, method, 'a-post', origin);
      assert.equal(res.status, 403);
    });
  }
}

test('GET: an unknown slug has count 0', async () => {
  assert.equal(await count(likeDb(), 'GET', 'never-liked'), 0);
});

test('POST: increments and returns the count', async () => {
  const db = likeDb();
  assert.equal(await count(db, 'POST', 'a-post'), 1);
  assert.equal(await count(db, 'POST', 'a-post'), 2);
  assert.equal(await count(db, 'GET', 'a-post'), 2);
  assert.equal(await count(db, 'GET', 'another-post'), 0);
});

test('prod and beta count the same slug separately', async () => {
  const db = likeDb();
  await count(db, 'POST', 'a-post', PROD);
  await count(db, 'POST', 'a-post', PROD);
  await count(db, 'POST', 'a-post', BETA);
  assert.equal(await count(db, 'GET', 'a-post', PROD), 2);
  assert.equal(await count(db, 'GET', 'a-post', BETA), 1);
});

test('a 100-character slug is accepted', async () => {
  assert.equal(await count(likeDb(), 'POST', 'a'.repeat(100)), 1);
});

test('the slug of every blog post is accepted', async () => {
  const slugs = readdirSync(BLOG_DIR, { recursive: true })
    .filter((file) => file.endsWith('.md'))
    .map((file) => file.slice(0, -'.md'.length));
  assert.ok(slugs.length > 0);

  const db = likeDb();
  for (const slug of slugs) {
    // Encoded as LikeButton.astro sends it.
    const res = await send(db, 'GET', encodeURIComponent(slug));
    assert.equal(res.status, 200, `the like Worker rejects the slug "${slug}"`);
  }
});
