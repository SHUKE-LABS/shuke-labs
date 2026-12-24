// Behaviour tests for the like control (issue #233). They run the client script
// from a built post page against a small DOM stub and a scripted `fetch`, so
// they cover the shipped code without a browser. Real layout is not covered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const blogDist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'blog');
const skip = !existsSync(blogDist) && 'dist/ not built';

const ENDPOINT = 'https://like.example';
const FLAG = 'like:x';

const json = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const notJson = { ok: true, status: 200, json: async () => JSON.parse('<html>') };
const networkError = new TypeError('Failed to fetch');

// Lets every promise chain started by the client run to its end.
const settle = () => new Promise((resolve) => setImmediate(resolve));

function builtLikeControl() {
  for (const entry of readdirSync(blogDist, { withFileTypes: true })) {
    const page = join(blogDist, entry.name, 'index.html');
    if (!entry.isDirectory() || !existsSync(page)) continue;
    const html = readFileSync(page, 'utf8');
    const wrapper = html.match(/<div\b([^>]*)>\s*<button\b[^>]*class="like-button\b/);
    if (!wrapper) continue;
    const script = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)]
      .map(([, source]) => source)
      .find((source) => source.includes('.like-button'));
    assert.ok(script, 'like client module found');
    return { script, hidden: /\shidden(?=[\s=]|$)/.test(wrapper[1]) };
  }
  assert.fail('no built post carries the like control');
}

// Loads the page with `get` as the answer to the initial GET. Each click's POST
// takes the next entry of `posts`. An Error entry is a rejected fetch.
async function loadPage({ get, posts = [] }) {
  const { script, hidden } = builtLikeControl();
  const answers = [...posts];
  const requests = [];
  const store = new Map();
  const attributes = new Map([['aria-pressed', 'false']]);
  const block = { hidden };
  const count = { textContent: '·' };
  const heart = { setAttribute() {} };
  let onClick;
  const button = {
    dataset: { slug: 'x', endpoint: ENDPOINT },
    classList: { toggle() {} },
    closest: (selector) => (selector === '.like-block' ? block : null),
    querySelector: (selector) => ({ '.like-count': count, '.like-heart': heart })[selector] ?? null,
    setAttribute: (name, value) => attributes.set(name, value),
    addEventListener: (type, listener) => {
      if (type === 'click') onClick = listener;
    },
  };

  vm.runInNewContext(script, {
    document: { querySelectorAll: (selector) => (selector === '.like-button' ? [button] : []) },
    localStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    fetch: async (url, { method = 'GET' } = {}) => {
      requests.push(`${method} ${url}`);
      const answer = method === 'GET' ? get : answers.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  await settle();

  return {
    block,
    count,
    requests,
    pressed: () => attributes.get('aria-pressed'),
    flag: () => store.get(FLAG) ?? null,
    click: () => onClick(),
  };
}

const unusable = {
  'the endpoint is unreachable': networkError,
  'the GET answers 500': json({ slug: 'x', count: 3 }, 500),
  'the GET body is not JSON': notJson,
  'the GET body is null': json(null),
  'count is missing': json({ slug: 'x' }),
  'count is null': json({ slug: 'x', count: null }),
  'count is a string': json({ slug: 'x', count: '3' }),
};
for (const [name, get] of Object.entries(unusable)) {
  test(`like block stays hidden when ${name}`, { skip }, async () => {
    const page = await loadPage({ get });
    assert.deepEqual(page.requests, [`GET ${ENDPOINT}/like/x`]);
    assert.equal(page.block.hidden, true);
  });
}

for (const value of [3, 0]) {
  test(`like block is shown with a count of ${value}`, { skip }, async () => {
    const page = await loadPage({ get: json({ slug: 'x', count: value }) });
    assert.equal(page.block.hidden, false);
    assert.equal(page.count.textContent, String(value));
    assert.equal(page.pressed(), 'false');
  });
}

test('a counted click shows the count from the POST', { skip }, async () => {
  // 7, not 4: the optimistic +1 alone must not satisfy this.
  const page = await loadPage({ get: json({ slug: 'x', count: 3 }), posts: [json({ slug: 'x', count: 7 })] });
  page.click();
  assert.equal(page.count.textContent, '4', 'optimistic +1 before the POST answers');
  await settle();
  assert.equal(page.count.textContent, '7');
  assert.equal(page.pressed(), 'true');
  assert.equal(page.flag(), '1');
  assert.equal(page.block.hidden, false);
});

for (const [name, failure] of Object.entries({ 'answers 500': json({}, 500), 'is unreachable': networkError })) {
  test(`a click is undone and can be retried when the POST ${name}`, { skip }, async () => {
    const page = await loadPage({
      get: json({ slug: 'x', count: 3 }),
      posts: [failure, json({ slug: 'x', count: 4 })],
    });
    page.click();
    assert.equal(page.pressed(), 'true');
    await settle();
    assert.equal(page.count.textContent, '3');
    assert.equal(page.pressed(), 'false');
    assert.equal(page.flag(), null);

    page.click();
    await settle();
    assert.equal(page.count.textContent, '4');
    assert.equal(page.requests.filter((r) => r.startsWith('POST')).length, 2);
  });
}
