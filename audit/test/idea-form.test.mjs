// Behaviour tests for the idea form (issue #264). They run the client script
// from the built /ideas page against a small DOM stub and a scripted `fetch`, so
// they cover the shipped code without a browser. Real layout and the real
// Turnstile widget are not covered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { clientScript } from './client-script.mjs';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
const skip = !existsSync(dist) && 'dist/ not built';

const ENDPOINT = 'https://ideas.example';
const MISSING =
  'The anti-bot check has not loaded. Wait a moment and try again. If a content blocker or network filter is on, allow challenges.cloudflare.com, copy your text and reload the page. You can also email contact@shukelabs.com.';
const UNSOLVED = 'Please complete the anti-bot check.';

// Lets every promise chain started by the client run to its end.
const settle = () => new Promise((resolve) => setImmediate(resolve));

function builtIdeaScript() {
  const html = readFileSync(join(dist, 'ideas', 'index.html'), 'utf8');
  const script = clientScript(html, '.idea-form');
  assert.ok(script, 'idea form client module found');
  return script;
}

// Loads the page before the anti-bot script has run: no `window.turnstile` and
// no token field. `loadWidget` adds both, with an empty token until it is solved.
function loadPage() {
  const requests = [];
  const window = {};
  let token = null;
  let submit;

  const input = { value: '' };
  const button = { disabled: false };
  const classes = new Set();
  const result = {
    textContent: '',
    classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
    append(child) {
      this.textContent += typeof child === 'string' ? child : child.textContent;
    },
  };
  const form = {
    dataset: { endpoint: ENDPOINT },
    querySelector: (selector) =>
      ({
        '.idea-input': input,
        '.idea-submit': button,
        '.idea-result': result,
        '[name="cf-turnstile-response"]': token,
      })[selector] ?? null,
    addEventListener: (type, listener) => {
      if (type === 'submit') submit = listener;
    },
    reset() {
      input.value = '';
    },
  };

  vm.runInNewContext(builtIdeaScript(), {
    window,
    document: {
      querySelectorAll: (selector) => (selector === '.idea-form' ? [form] : []),
      createElement: () => ({ textContent: '' }),
    },
    fetch: async (url, { method, body }) => {
      requests.push([`${method} ${url}`, JSON.parse(body)]);
      return { ok: true, status: 200, json: async () => ({ id: 'x', receiptUrl: `${ENDPOINT}/idea/x` }) };
    },
  });

  return {
    input,
    button,
    result,
    requests,
    failed: () => classes.has('text-red-600'),
    loadWidget(value = '') {
      window.turnstile = { reset() {} };
      token = { value };
    },
    async submit() {
      submit({ preventDefault() {} });
      await settle();
    },
  };
}

for (const [state, expected] of Object.entries({ missing: MISSING, unsolved: UNSOLVED })) {
  test(`a submit with the anti-bot check ${state} says so and sends nothing`, { skip }, async () => {
    const page = loadPage();
    if (state === 'unsolved') page.loadWidget();
    page.input.value = 'my idea';
    await page.submit();
    assert.equal(page.result.textContent, expected);
    assert.equal(page.failed(), true);
    assert.deepEqual(page.requests, []);
    assert.equal(page.input.value, 'my idea', 'the draft is kept');
    assert.equal(page.button.disabled, false);
  });
}

test('a retry after the anti-bot check loads late sends the idea', { skip }, async () => {
  const page = loadPage();
  page.input.value = 'my idea';
  await page.submit();
  assert.equal(page.result.textContent, MISSING);

  page.loadWidget('token');
  await page.submit();
  assert.deepEqual(page.requests, [
    [`POST ${ENDPOINT}/submit`, { input: 'my idea', turnstileToken: 'token' }],
  ]);
  assert.match(page.result.textContent, /in the review queue/);
  assert.equal(page.failed(), false);
  assert.equal(page.input.value, '');
});
