// Behaviour tests for the comment form (issues #249 and #264). They run the client script
// from the built Ferry pages against a small DOM stub and a scripted `fetch`, so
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

const PAGES = {
  zh: join(dist, 'ferry', 'index.html'),
  en: join(dist, 'products', 'ferry', 'index.html'),
};
const COMMENTS_URL = 'https://comments.example/comments/ferry';

const json = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const notJson = (status) => ({ ok: false, status, json: async () => JSON.parse('<html>') });
const networkError = new TypeError('Failed to fetch');

const listing = (...bodies) =>
  json({
    slug: 'ferry',
    comments: bodies.map((body, i) => ({
      id: String(i),
      slug: 'ferry',
      displayName: 'Ada',
      body,
      createdAt: '2026-12-25T00:00:00.000Z',
    })),
  });
const posted = json({ id: 'new', slug: 'ferry', status: 'published' }, 201);

// Lets every promise chain started by the client run to its end.
const settle = () => new Promise((resolve) => setImmediate(resolve));

function node(props = {}) {
  let text = '';
  const classes = new Set();
  return {
    children: [],
    listeners: {},
    get textContent() {
      return text + this.children.map((child) => child.textContent).join('');
    },
    set textContent(value) {
      text = String(value);
      this.children = [];
    },
    classList: {
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    append(...children) {
      this.children.push(...children);
    },
    replaceChildren(...children) {
      text = '';
      this.children = children;
    },
    addEventListener(type, listener) {
      this.listeners[type] = listener;
    },
    ...props,
  };
}

function builtComments(locale) {
  const html = readFileSync(PAGES[locale], 'utf8');
  const section = html.match(/<section\b[^>]*\sdata-comments\b[\s\S]*?<\/section>/)?.[0];
  assert.ok(section, 'comments section found');
  const script = clientScript(html, '[data-comments]');
  assert.ok(script, 'comments client module found');
  const hidden = (className) => {
    const tag = section.match(new RegExp(`<\\w+[^>]*class="${className}\\b[^>]*>`))?.[0];
    assert.ok(tag, `${className} found`);
    return /\shidden(?=[\s=>])/.test(tag);
  };
  return {
    script,
    locale: section.match(/data-locale="([^"]*)"/)?.[1],
    formHidden: hidden('comments-form'),
    unavailableHidden: hidden('comments-unavailable'),
  };
}

// Loads the page. GETs and POSTs take the next entry of `gets` and `posts`; an
// Error entry is a rejected fetch. `turnstile` is the anti-bot check's state:
// 'solved', 'unsolved', or 'missing' when its script never ran.
async function loadPage(locale, { gets, posts = [], turnstile = 'solved' }) {
  const built = builtComments(locale);
  const answers = { GET: [...gets], POST: [...posts] };
  const requests = [];
  let turnstileResets = 0;

  const body = node({ value: '' });
  const name = node({ value: '' });
  const version = node({ value: '' });
  const token = turnstile === 'missing' ? null : node({ value: turnstile === 'solved' ? 'token' : '' });
  const button = node({ disabled: false });
  const list = node();
  const result = node();
  const unavailable = node({ hidden: built.unavailableHidden });
  const form = node({
    hidden: built.formHidden,
    querySelector: (selector) => (selector === '[name="cf-turnstile-response"]' ? token : null),
    reset() {
      for (const field of [body, name, version]) field.value = '';
    },
  });
  const parts = {
    '.comments-list': list,
    '.comments-form': form,
    '.comments-body': body,
    '.comments-name': name,
    '.comments-version': version,
    '.comments-submit': button,
    '.comments-result': result,
    '.comments-unavailable': unavailable,
  };
  const root = {
    dataset: { endpoint: 'https://comments.example', slug: 'ferry', locale: built.locale },
    querySelector: (selector) => parts[selector] ?? null,
  };

  vm.runInNewContext(built.script, {
    window: turnstile === 'missing' ? {} : { turnstile: { reset: () => (turnstileResets += 1) } },
    document: {
      querySelectorAll: (selector) => (selector === '[data-comments]' ? [root] : []),
      createElement: () => node(),
      createTextNode: (value) => ({ textContent: value }),
    },
    fetch: async (url, { method = 'GET' } = {}) => {
      requests.push(`${method} ${url}`);
      assert.ok(answers[method].length, `unexpected ${method}`);
      const answer = answers[method].shift();
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  await settle();

  return {
    list,
    form,
    body,
    button,
    result,
    unavailable,
    requests,
    turnstileResets: () => turnstileResets,
    failed: () => result.classList.contains('text-red-600'),
    async post(text) {
      body.value = text;
      form.listeners.submit({ preventDefault() {} });
      await settle();
    },
  };
}

const TEXT = {
  zh: {
    success: '评论已发布。',
    fallback: '评论暂时不可用，请稍后再试。',
    unsolved: '请先完成反机器人验证。',
    missing:
      '反机器人验证尚未加载。请稍等片刻再试。如果启用了内容拦截器或网络过滤，请放行 challenges.cloudflare.com，复制已写的内容后刷新页面。也可以发邮件到 contact@shukelabs.com 联系我们。',
    codes: {
      forbidden: '请在 shukelabs.com 网站上发表评论。',
      malformed: '评论为空，或某项内容过长。请检查各项内容，重新完成验证后再发表。',
      spam: '反机器人验证未通过，请重新验证后再发表。',
      'rate-limit': '本小时评论次数已达上限，请稍后再试。',
    },
  },
  en: {
    success: 'Your comment is live.',
    fallback: 'Comments are unavailable right now. Please try again later.',
    unsolved: 'Please complete the anti-bot check.',
    missing:
      'The anti-bot check has not loaded. Wait a moment and try again. If a content blocker or network filter is on, allow challenges.cloudflare.com, copy your text and reload the page. You can also email contact@shukelabs.com.',
    codes: {
      forbidden: 'Please comment from the shukelabs.com site.',
      malformed:
        'The comment is empty, or one of the fields is too long. Please check every field, complete the anti-bot check again and retry.',
      spam: 'The anti-bot check failed. Please complete it again and retry.',
      'rate-limit': 'You have reached the hourly comment limit. Please try again later.',
    },
  },
};
const STATUS = { forbidden: 403, malformed: 400, spam: 403, 'rate-limit': 429 };

const failedGets = { 'answers 500': json({}, 500), 'is unreachable': networkError };

for (const locale of ['zh', 'en']) {
  const text = TEXT[locale];

  for (const [name, failure] of Object.entries(failedGets)) {
    test(`${locale}: a posted comment still reads as posted when the reload ${name}`, { skip }, async () => {
      const page = await loadPage(locale, {
        gets: [listing('first'), failure, listing('second', 'first')],
        posts: [posted, posted],
      });
      await page.post('mine');
      assert.deepEqual(page.requests, [`GET ${COMMENTS_URL}`, `POST ${COMMENTS_URL}`, `GET ${COMMENTS_URL}`]);
      assert.equal(page.result.textContent, text.success);
      assert.equal(page.failed(), false);
      assert.match(page.list.textContent, /first/);
      assert.equal(page.unavailable.hidden, true);
      assert.equal(page.form.hidden, false);
      assert.equal(page.button.disabled, false);
      assert.equal(page.body.value, '');
      assert.equal(page.turnstileResets(), 1);

      await page.post('again');
      assert.equal(page.result.textContent, text.success);
      assert.match(page.list.textContent, /second/);
    });

    test(`${locale}: the form is hidden when the first load ${name}`, { skip }, async () => {
      const page = await loadPage(locale, { gets: [failure] });
      assert.equal(page.unavailable.hidden, false);
      assert.equal(page.form.hidden, true);
      assert.equal(page.list.textContent, '');
    });
  }

  test(`${locale}: a posted comment reloads the list`, { skip }, async () => {
    const page = await loadPage(locale, { gets: [listing('first'), listing('mine', 'first')], posts: [posted] });
    await page.post('mine');
    assert.equal(page.result.textContent, text.success);
    assert.equal(page.list.children.length, 2);
    assert.match(page.list.textContent, /mine/);
  });

  for (const turnstile of ['missing', 'unsolved']) {
    test(`${locale}: a submit with the anti-bot check ${turnstile} says so and sends nothing`, { skip }, async () => {
      const page = await loadPage(locale, { gets: [listing('first')], turnstile });
      await page.post('mine');
      assert.equal(page.result.textContent, text[turnstile]);
      assert.equal(page.failed(), true);
      assert.deepEqual(page.requests, [`GET ${COMMENTS_URL}`]);
      assert.equal(page.body.value, 'mine', 'the draft is kept');
      assert.equal(page.button.disabled, false);
    });
  }

  const rejections = {
    ...Object.fromEntries(
      Object.entries(text.codes).map(([code, expected]) => [
        `the code ${code}`,
        [json({ error: code, message: 'Worker message' }, STATUS[code]), expected],
      ]),
    ),
    'an unknown code': [json({ error: 'teapot', message: 'Worker message' }, 418), text.fallback],
    'no code': [json({ message: 'Worker message' }, 500), text.fallback],
    'a body that is not JSON': [notJson(502), text.fallback],
    'a null body': [json(null, 500), text.fallback],
  };
  for (const [name, [answer, expected]] of Object.entries(rejections)) {
    test(`${locale}: a POST rejected with ${name} shows the ${locale} text`, { skip }, async () => {
      const page = await loadPage(locale, { gets: [listing('first')], posts: [answer] });
      await page.post('mine');
      assert.equal(page.result.textContent, expected);
      assert.equal(page.failed(), true);
      assert.equal(page.body.value, 'mine', 'the draft is kept');
      assert.equal(page.form.hidden, false);
      assert.equal(page.button.disabled, false);
      assert.match(page.list.textContent, /first/);
    });
  }
}
