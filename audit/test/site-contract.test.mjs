// Site-contract tests for issue #146: shukelabs.com is the company site. These
// assert the user-visible route/content contracts from the ticket's acceptance
// criteria against the built `dist/` output, so a future change that drops the
// Cloud badge, retargets a redirect, or restores a removed sales route fails CI.
// They are contract checks, not page snapshots — each test pins one AC clause.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { clientScript } from './client-script.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = join(root, 'dist');
const hasDist = existsSync(dist) && statSync(dist).isDirectory();
const read = (...p) => readFileSync(join(dist, ...p), 'utf8');
const blogSource = join(root, 'src', 'content', 'blog');

function frontmatter(source) {
  return source.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
}

function frontmatterValue(source, key) {
  const value = source.match(new RegExp(`^${key}:\\s*(.+?)\\s*$`, 'm'))?.[1];
  if (!value) return null;
  const quoted = value.match(/^(['"])(.*)\1$/);
  return quoted?.[2] ?? value;
}

const blogPosts = readdirSync(blogSource, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
  .map((entry) => {
    const id = entry.name.slice(0, -'.md'.length);
    const source = readFileSync(join(blogSource, entry.name), 'utf8');
    const meta = frontmatter(source);
    return {
      id,
      lang: frontmatterValue(meta, 'lang') ?? 'en',
      zhVersion: frontmatterValue(meta, 'zhVersion'),
    };
  });

const localZhPairs = blogPosts
  .filter(({ zhVersion }) => zhVersion && !/^https?:\/\//.test(zhVersion))
  .map(({ id, zhVersion }) => ({ parent: id, companion: zhVersion }));

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function languageLinkPattern(href, label) {
  return new RegExp(
    `href="${escapeRegex(href)}"[^>]*>[\\s\\S]*?\\[${escapeRegex(label)}\\]`,
  );
}

// AC1 — the homepage leads with the company and the in-development Cloud
// section, and never carries plan pricing or a checkout link.
test('homepage: company hero, Cloud badge, self-hosted link, no checkout', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('index.html');
  assert.match(html, /Build more, struggle less/);
  assert.match(html, /My AI Team Cloud/);
  assert.match(html, /In development/);
  assert.match(html, /href="https:\/\/mat\.shukelabs\.com"/);
  assert.doesNotMatch(html, /lemonsqueezy\.com/i);
  assert.doesNotMatch(html, /\/pricing/);
  assert.match(html, /Latest writing/);
});

// AC1 — inside the Cloud section itself: vision and features only. No form,
// no button, no mailto, and no link other than the sanctioned inline one to
// the self-hosted product site.
test('Cloud section carries no form, button, mailto, or app link', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('index.html');
  const cloud = html.match(/<section[^>]*id="cloud"[\s\S]*?<\/section>/)?.[0] ?? '';
  assert.ok(cloud, '#cloud section found');
  assert.doesNotMatch(cloud, /<form\b/);
  assert.doesNotMatch(cloud, /<button\b/);
  assert.doesNotMatch(cloud, /mailto:/i);
  const links = [...cloud.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m[1]);
  const allowed = ['https://mat.shukelabs.com', '#cloud'];
  for (const href of links) {
    assert.ok(
      allowed.some((a) => href === a || href.startsWith(`${a}#`) || href.startsWith('#')),
      `unapproved link inside #cloud: ${href}`,
    );
  }
});

// AC2 — the removed sales routes are gone from the build and `_redirects`
// maps each old path exactly as the ticket lists.
test('removed sales routes absent from dist', { skip: !hasDist && 'dist/ not built' }, () => {
  for (const route of ['pricing/index.html', 'products/my-ai-team/index.html', 'products/my-ai-team/how-it-works/index.html', 'products/my-ai-team/session-modes/index.html']) {
    assert.equal(existsSync(join(dist, route)), false, `${route} must not be built`);
  }
});

test('_redirects maps the removed sales paths, the privacy-policy aliases and the QR short addresses, with and without a trailing slash', () => {
  const lines = read('_redirects')
    .split('\n')
    .filter((l) => l.trim() && !l.trim().startsWith('#'))
    .map((l) => l.trim().split(/\s+/));
  const expected = [
    ['/pricing', 'https://mat.shukelabs.com/#plans', '301'],
    ['/products/my-ai-team', 'https://mat.shukelabs.com/', '301'],
    ['/products/my-ai-team/how-it-works', 'https://mat.shukelabs.com/', '301'],
    ['/products/my-ai-team/session-modes', 'https://mat.shukelabs.com/#modes', '301'],
    ['/products/my-ai-team/ideas', '/ideas', '301'],
    ['/happynotes/privacy-policy', '/happynotes/privacy/', '301'],
    ['/newwords/privacy-policy', '/newwords/privacy/', '301'],
    ['/ferry/privacy-policy', '/ferry/privacy/', '301'],
    ['/talkhelper/privacy-policy', '/talkhelper/privacy/', '301'],
    ['/happynotes', '/products/happynotes/', '302'],
    ['/newwords', '/products/newwords/', '302'],
  ];
  // Cloudflare Pages matches exactly, so both slash forms need their own rule.
  for (const [path, to, status] of expected) {
    for (const from of [path, `${path}/`]) {
      const rule = lines.find(([f]) => f === from);
      assert.ok(rule, `missing redirect for ${from}`);
      assert.deepEqual(rule, [from, to, status]);
    }
  }
});

// AC3 — /ideas serves the form with company-scoped copy, and the nav points
// at /ideas without a Pricing link.
test('ideas page: company scope, form wired to the endpoint', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('ideas', 'index.html');
  assert.match(html, /any SHUKE\s+Labs product/);
  assert.match(html, /data-endpoint="https:\/\/ideas\.shukelabs\.com"/);
  assert.match(html, /cf-turnstile/);
  assert.match(html, /href="\/"/); // back-link to the company home
  assert.doesNotMatch(html, /products\/my-ai-team/);
});

// Issue #215 — an accepted idea is published verbatim on GitHub, so the form
// says so before the visitor can submit, and the privacy policy describes what
// happens to idea text and likes. Whitespace is collapsed because the copy wraps.
test('ideas form: publication notice and privacy link precede the submit button', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('ideas', 'index.html').replace(/\s+/g, ' ');
  const section = html.match(/<section[^>]*id="submit-idea".*?<\/section>/)?.[0] ?? '';
  assert.ok(section, '#submit-idea section found');
  const submitAt = section.search(/<button[^>]*type="submit"/);
  assert.ok(submitAt > 0, 'submit button found');
  const beforeSubmit = section.slice(0, submitAt);
  assert.match(beforeSubmit, /published word for word as a public GitHub issue/);
  assert.match(beforeSubmit, /leave out personal or confidential details/);
  assert.match(beforeSubmit, /href="\/privacy"/);
});

// Issue #217 — merges are autonomous (#126), so neither page may promise a
// person at the merge.
test('ideas and about pages describe the autonomous merge', { skip: !hasDist && 'dist/ not built' }, () => {
  const ideas = read('ideas', 'index.html').replace(/\s+/g, ' ');
  assert.doesNotMatch(ideas, /A human merges it/);
  assert.doesNotMatch(ideas, /Nothing ships automatically/);
  assert.match(ideas, /Merges are autonomous, gated by an independent review and a green test suite/);

  const about = read('about', 'index.html').replace(/\s+/g, ' ');
  assert.doesNotMatch(about, /final merge gate/);
  assert.match(about, /with a person keeping direction\./);
});

test('privacy policy: covers idea submissions and likes', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('privacy', 'index.html').replace(/\s+/g, ' ');
  const paragraph = (label) =>
    html.match(new RegExp(`<p[^>]*> ?<strong[^>]*>${label}\\.</strong>.*?</p>`))?.[0] ?? '';

  const ideas = paragraph('Ideas');
  assert.ok(ideas, 'ideas paragraph found');
  assert.match(ideas, /stores the idea text, a salted hash of the submitting IP, a timestamp/);
  assert.match(ideas, /Stored ideas have no expiry/);
  assert.match(ideas, /sends your IP address to Cloudflare Turnstile/);
  assert.match(ideas, /store the IP only as the salted hash/);
  assert.match(ideas, /AI model service reads the idea text/);
  assert.match(ideas, /accepted, its text is published word for word in a public GitHub issue/);
  assert.match(ideas, /receipt link can also read the text/);

  const likes = paragraph('Likes');
  assert.ok(likes, 'likes paragraph found');
  assert.match(likes, /only the post slug/);
  assert.match(likes, /anonymous count/);
  assert.match(likes, /flag in your own browser/);

  assert.doesNotMatch(html, /comment form is the exception/);
});

// Issue #247 — the app's paywall opens /privacy, so that page has to lead to the
// product policies.
test('privacy policy: links each product policy', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('privacy', 'index.html').replace(/\s+/g, ' ');
  const list = html.match(/<h2[^>]*>Product policies<\/h2>.*?<\/ul>/)?.[0] ?? '';
  assert.ok(list, 'product policies list found');
  for (const [product, href] of [
    ['HappyNotes', '/happynotes/privacy'],
    ['New Words', '/newwords/privacy/'],
    ['Ferry', '/ferry/privacy'],
    ['TalkHelper', '/talkhelper/privacy'],
  ]) {
    assert.match(list, new RegExp(`<a href="${href}"[^>]*>${product}`));
  }
  assert.ok(html.indexOf(list) < html.indexOf('What we collect'), 'list sits near the top');
});

// Issue #247 — a policy edit has to move the date readers see; update it here too.
test('privacy policies: show the date of their last change', { skip: !hasDist && 'dist/ not built' }, () => {
  for (const [page, date] of [
    [['privacy'], 'Last updated: 27 December 2026'],
    [['happynotes', 'privacy'], 'Last updated: 25 December 2026'],
    [['newwords', 'privacy'], 'Last Updated: December 27, 2026'],
  ]) {
    assert.ok(read(...page, 'index.html').includes(date), page.join('/'));
  }
});

// Issues #247, #259, #263 — each language section must describe what the released app and API
// do, so a correction made in one language cannot be missed in the other.
const happyNotesPolicy = {
  zh: {
    appleSignIn: [/通过 Apple 登录同样是可选的/, /Apple 账户标识、电子邮件地址（可能是 Apple 的私密转发地址）/, /Apple 是否已验证该邮箱/, /保存该账户标识和 Apple 签发的刷新令牌/],
    historyImport: [/只有在你主动发起时/, /已关联的饭否或 Mastodon 账户读取帖子和照片/, /保存为私密笔记/, /来源、账户、进度和最近一次错误/, /照片会重新托管.*公开 URL/],
    imageRemoval: [
      /上传的图片（包括导入时重新托管的照片）会在后台删除，约在账户删除一小时后开始/,
      /只有仅由你的账户上传、且没有出现在其他用户笔记中的图片才会删除/,
      /2026 年 12 月 25 日之前上传的图片会保留，因为当时图片存储没有记录上传者/,
      /共享缓存中的副本在约 9 天内仍可能加载；已经加载过该图片的浏览器可能会更久地保留/,
      /图片删除后，我们的备份中还会保留一份副本，最多 30 天，与数据库备份相同/,
    ],
    deletion: [/请求 Apple 撤销.*不保证撤销成功/],
    avatar: [/由电子邮件哈希生成的 Gravatar 链接；我们保存该地址/, /应用不会加载/],
    email: [
      /你登录后请求验证邮箱时，HappyNotes 会发送验证邮件；有人在重置密码时填写你账户的邮箱地址，HappyNotes 会发送密码重置邮件/,
      /如果账户没有密码，这封邮件只说明该账户的登录方式，不含链接/,
      /这些邮件通过 Resend 发送，Resend 会收到你的电子邮件地址和邮件内容，包括其中的一次性链接/,
      /对每封邮件，HappyNotes 会保存该地址、链接令牌的哈希（如有）和时间戳，不保存令牌本身；这些记录会随账户一起删除/,
    ],
    companies: [/Cloudflare、RackNerd、Microsoft Azure、Resend、Google、Apple 以及/],
    outdated: /加载图片时|Gravatar（Automattic）|图片文件不会随账户删除|公开笔记列表会[^。]*返回/,
  },
  en: {
    appleSignIn: [/Sign in with Apple is also optional/, /Apple account identifier, email address \(which may be an Apple private relay address\)/, /whether Apple has verified it/, /store that identifier and a refresh token issued by Apple/],
    historyImport: [/runs only when you start it/, /reads posts and photos from the Fanfou or Mastodon account you linked/, /saves them as private notes/, /source, account, progress, and last error/, /Photos are re-hosted at public image URLs/],
    imageRemoval: [
      /Uploaded images, including photos re-hosted by an import, are removed in the background, starting about one hour after the account is deleted/,
      /only when your account is the only one that uploaded it and no other user's note contains it/,
      /Images uploaded before 25 December 2026 are kept, because image storage did not record who uploaded them/,
      /can still load from shared caches for about 9 days, and a browser that already loaded it can keep its own copy longer/,
      /A copy also stays in our backup for up to 30 days after the removal, like the database backups/,
    ],
    deletion: [/asks Apple to revoke.*cannot promise that the revocation succeeds/],
    avatar: [/Gravatar link built from a hash of your email; we store that URL/, /the app does not load/],
    email: [
      /sends an email-verification mail when you ask for one while signed in, and a password-reset mail when someone enters your account's email address in a reset request/,
      /If the account has no password, that mail names its sign-in methods and has no link/,
      /these mails through Resend, which receives your email address and the content of the mail, including any one-time link/,
      /For each mail, HappyNotes stores the address, a hash of any link token, and timestamps, not the token itself; these records are deleted with your account/,
    ],
    companies: [/Cloudflare, RackNerd, Microsoft Azure, Resend, Google, Apple, and any/],
    outdated: /when the image loads|Gravatar \(Automattic\)|image files are not removed|public notes listing returns/,
  },
};

for (const [lang, expected] of Object.entries(happyNotesPolicy)) {
  test(`HappyNotes privacy policy (${lang}): Apple sign-in, import, image removal, avatar, email`, { skip: !hasDist && 'dist/ not built' }, () => {
    const html = read('happynotes', 'privacy', 'index.html').replace(/\s+/g, ' ');
    const section = html.match(new RegExp(`<section lang="${lang}"[^>]*>.*?</section>`))?.[0] ?? '';
    assert.ok(section, `${lang} section found`);
    for (const topic of ['appleSignIn', 'historyImport', 'imageRemoval', 'deletion', 'avatar', 'email', 'companies']) {
      for (const statement of expected[topic]) assert.match(section, statement, topic);
    }
    assert.doesNotMatch(section, expected.outdated);
  });
}

// Issue #284 — the store listings link to this page, so it has to carry the whole policy.
test('New Words privacy policy: every section and its key statements', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('newwords', 'privacy', 'index.html').replace(/\s+/g, ' ');
  assert.ok(html.includes('<title>New Words Privacy Policy'), 'page title');
  for (const [id, heading, ...statements] of [
    ['information-we-collect', '1. Information We Collect', /Google or Apple sign-in \(optional\)/, /store a refresh token from Apple/, /Vocabulary words you add/],
    ['how-we-use-information', '2. How We Use Information', /in Discover to other learners of the same language, without your name/],
    ['data-storage-and-security', '3. Data Storage and Security', /Local Storage \(on your device\)/, /Server Storage \(encrypted and secure\)/],
    ['third-party-services', '4. Third-Party Services', /AI providers \(OpenAI and OpenRouter\)/, /may send the audio to the platform vendor/, /do not use analytics, advertising, or tracking/],
    ['ai-content-reports', '5. AI Content Reports', /your mail app sends it from your email address/],
    ['your-rights', '6. Your Rights', /permanently delete your account, word list, progress, favorites and settings in the app/],
    ['contact-information', '7. Contact Information', /newwords\.via\.stories@gmail\.com/],
    ['policy-updates', '8. Policy Updates', /updating the “Last Updated” date/],
  ]) {
    const section = html.match(new RegExp(`<section id="${id}"[^>]*>.*?</section>`))?.[0] ?? '';
    assert.ok(section, `#${id} found`);
    assert.ok(html.includes(`href="#${id}"`), `contents list links to #${id}`);
    const text = plainText(section);
    assert.ok(text.includes(heading), heading);
    for (const statement of statements) assert.match(text, statement);
  }
});

test('no page links to the old New Words policy address', { skip: !hasDist && 'dist/ not built' }, () => {
  const pages = readdirSync(dist, { recursive: true }).filter((file) => file.endsWith('.html'));
  assert.ok(pages.length > 0, 'built pages found');
  for (const page of pages) assert.ok(!read(page).includes('newwords.shukebeta.com/privacy-policy'), page);
});

// Issues #274, #275 — store forms link to these pages, so each language has to cover every topic alone.
const happyNotesTerms = {
  zh: [
    /由新西兰公司 SHUKE Labs Ltd（下称“我们”）提供/,
    /年满 13 岁/,
    /笔记和图片归你所有/,
    /任何人都可以读取公开笔记。图片链接始终是公开 URL/,
    /请勿使用 HappyNotes：/,
    /订阅是可选的/,
    /由 Apple App Store 或 Google Play 销售并收费，价格以商店显示的为准/,
    /自动续期，直到你在商店账户中取消/,
    /直到已付费的订阅期结束/,
    /向你购买订阅的商店申请退款/,
    /不会取消 App Store 或 Google Play 的订阅/,
    /按“现状”提供/,
    /不对因使用或无法使用 HappyNotes 而造成的损失或损害承担责任/,
    /受新西兰法律管辖.*强制性消费者权利/,
    /可能会更新本条款/,
  ],
  en: [
    /provided by SHUKE Labs Ltd \("we"\), a New Zealand company/,
    /at least 13 years old/,
    /notes and images belong to you/,
    /Anyone can read a public note\. Image URLs are always public/,
    /Do not use HappyNotes to:/,
    /subscription is optional/,
    /sold and billed by the Apple App Store or Google Play, at the price the store shows/,
    /renews automatically until you cancel it in your store account/,
    /until the end of the period you have paid for/,
    /ask the store where you bought the subscription/,
    /does not cancel an App Store or Google Play subscription/,
    /provided "as is"/,
    /not liable for any loss or damage arising from your use of, or inability to use, HappyNotes/,
    /governed by the laws of New Zealand.*mandatory consumer rights in your own country/,
    /may update these terms/,
  ],
};

const newWordsTerms = {
  zh: [
    /由新西兰公司 SHUKE Labs Ltd（下称“我们”）提供/,
    /年满 13 岁/,
    /你保存的单词和输入的文字归你所有/,
    /故事和单词解释由 AI 生成，可能有错误/,
    /其他用户可以在应用的“发现”页看到你生成的故事/,
    /请勿使用 New Words：/,
    /订阅是可选的，分为按月和按年两种/,
    /按月和按年订阅均由 Apple App Store 或 Google Play 销售并收费，价格以商店显示的为准/,
    /自动续期，直到你在商店账户中取消/,
    /直到已付费的订阅期结束/,
    /向你购买订阅的商店申请退款/,
    /不会取消 App Store 或 Google Play 的订阅/,
    /故事和解释会保留，但不再与你有任何关联/,
    /按“现状”提供/,
    /不对因使用或无法使用 New Words 而造成的损失或损害承担责任/,
    /受新西兰法律管辖.*强制性消费者权利/,
    /可能会更新本条款/,
  ],
  en: [
    /provided by SHUKE Labs Ltd \("we"\), a New Zealand company/,
    /at least 13 years old/,
    /words you save and the texts you enter belong to you/,
    /Stories and word explanations are generated by AI and may contain mistakes/,
    /Other users can see the stories you generate/,
    /Do not use New Words to:/,
    /subscription is optional, and comes as a monthly or a yearly plan/,
    /monthly and yearly plans are sold and billed by the Apple App Store or Google Play, at the price the store shows/,
    /renews automatically until you cancel it in your store account/,
    /until the end of the period you have paid for/,
    /ask the store where you bought the subscription/,
    /does not cancel an App Store or Google Play subscription/,
    /stories and explanations stay, with nothing that links them to you/,
    /provided "as is"/,
    /not liable for any loss or damage arising from your use of, or inability to use, New Words/,
    /governed by the laws of New Zealand.*mandatory consumer rights in your own country/,
    /may update these terms/,
  ],
};

const appTerms = [
  {
    app: 'HappyNotes',
    dir: 'happynotes',
    languages: happyNotesTerms,
    links: ['/happynotes/privacy/', '/delete-account/', 'mailto:dev@shukelabs.com'],
  },
  {
    app: 'New Words',
    dir: 'newwords',
    languages: newWordsTerms,
    links: ['/newwords/privacy/', '/delete-account/', 'mailto:newwords.via.stories@gmail.com'],
  },
];

for (const { app, dir, languages, links } of appTerms) {
  for (const [lang, statements] of Object.entries(languages)) {
    test(`${app} terms of service (${lang}): every topic, its links, no price`, { skip: !hasDist && 'dist/ not built' }, () => {
      const html = read(dir, 'terms', 'index.html').replace(/\s+/g, ' ');
      assert.ok(html.includes(`<title>${app} Terms of Service`), 'page title');
      const section = html.match(new RegExp(`<section lang="${lang}"[^>]*>.*?</section>`))?.[0] ?? '';
      assert.ok(section, `${lang} section found`);
      for (const statement of statements) assert.match(section, statement);
      for (const href of links) assert.ok(section.includes(`href="${href}"`), `links to ${href}`);
      assert.doesNotMatch(section, /[$¥€£]\s?\d|\b(USD|NZD|CNY)\b|\d\s?元|Polar/);
    });
  }
}

// Issue #233 — the like control is built hidden; the client shows it once the
// counter answers (audit/test/like-button.test.mjs covers that behaviour).
test('blog posts: the like block is built hidden', { skip: !hasDist && 'dist/ not built' }, () => {
  assert.ok(blogPosts.length > 0, 'expected at least one blog post');
  for (const { id } of blogPosts) {
    const html = read('blog', id, 'index.html');
    const wrapper = html.match(/<div\b([^>]*)>\s*<button\b[^>]*class="like-button\b/);
    assert.ok(wrapper, `${id}: like block found`);
    assert.match(wrapper[1], /\shidden(?=[\s=]|$)/, `${id}: like block must be hidden`);
  }
});

// Issue #191 — the generic comments component is enabled by product metadata
// on Ferry's English page and mounted directly on its Chinese page. A product
// that has not opted in must not inherit the form just because it uses the
// shared [slug] route.
test('Ferry pages carry the generic comments form, other products stay opted out', { skip: !hasDist && 'dist/ not built' }, () => {
  const english = read('products', 'ferry', 'index.html');
  const chinese = read('ferry', 'index.html');
  for (const html of [english, chinese]) {
    assert.match(html, /data-comments/);
    assert.match(html, /data-endpoint="https:\/\/comments\.shukelabs\.com"/);
    assert.match(html, /data-slug="ferry"/);
    assert.match(html, /cf-turnstile/);
    assert.match(html, /maxlength="2000"/);
    assert.match(html, /maxlength="80"/);
    assert.match(html, /class="comments-version[^\"]*"/);

    const commentsScript = clientScript(html, '[data-comments]');
    assert.ok(commentsScript, 'comments client module found');
    assert.match(commentsScript, /textContent/);
    assert.match(commentsScript, /appVersion/);
    assert.doesNotMatch(commentsScript, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  }
  assert.match(english, /App version \/ build \(optional\)/);
  assert.match(chinese, /App 版本 \/ 构建号（可选）/);
  assert.doesNotMatch(read('products', 'happynotes', 'index.html'), /data-comments/);
});

test('nav: no Pricing link, Submit an idea targets /ideas', { skip: !hasDist && 'dist/ not built' }, () => {
  const nav = read('index.html').match(/<nav[\s\S]*?<\/nav>/)?.[0] ?? '';
  assert.ok(nav, 'nav found');
  assert.doesNotMatch(nav, /href="\/pricing"/);
  assert.match(nav, /href="\/ideas"/);
});

// Issue #236 AC4 — phones get no GitHub link in the header, so the footer must
// keep one.
test('GitHub link: hidden in the header below sm, present in the footer', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('index.html');
  const githubLink = /<a\b[^>]*href="https:\/\/github\.com\/SHUKE-LABS"[^>]*>/;
  const headerLink = html.match(/<nav[\s\S]*?<\/nav>/)?.[0].match(githubLink)?.[0] ?? '';
  assert.match(headerLink, /class="hidden sm:inline /);
  assert.match(html.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? '', githubLink);
});

// AC4 — the schema has optional `site`, and the My AI Team card links out
// externally instead of to a local detail page.
test('product schema carries optional site url', () => {
  const schema = readFileSync(join(root, 'src', 'content.config.ts'), 'utf8');
  assert.match(schema, /site:\s*z\.string\(\)\.url\(\)\.optional\(\)/);
});

// Issue #188 AC1 — the blog schema accepts an explicit English version for
// Chinese posts that do not have a local companion inferred from zhVersion.
test('blog schema carries optional enVersion', () => {
  const schema = readFileSync(join(root, 'src', 'content.config.ts'), 'utf8');
  assert.match(schema, /enVersion:\s*z\.string\(\)\.optional\(\)/);
});

test('My AI Team card links to mat.shukelabs.com', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('index.html');
  // Several anchors may target the product site (the Cloud section's inline
  // link too); the card is the one ProductCard rendered — external, with
  // rel=noopener, wrapping the product title.
  const anchors = html.match(/<a\b[^>]*href="https:\/\/mat\.shukelabs\.com"[^>]*>[\s\S]*?<\/a>/g) ?? [];
  const card = anchors.find((a) => a.includes('rel="noopener"'));
  assert.ok(card, 'external product-card link found');
  assert.match(card, /My AI Team/);
  assert.doesNotMatch(html, /href="\/products\/my-ai-team"/);
});

test('my-ai-team frontmatter sets site and keeps no body', () => {
  const md = readFileSync(join(root, 'src', 'content', 'products', 'my-ai-team.md'), 'utf8');
  assert.match(md, /site:\s*"https:\/\/mat\.shukelabs\.com"/);
  assert.doesNotMatch(md, /^[\s\S]*This product has a dedicated hand-composed page/);
});

// AC5 — terms-of-sale points buyers at the product site.
test('terms-of-sale names mat.shukelabs.com', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('terms', 'index.html');
  assert.match(html, /id="terms-of-sale"/);
  assert.match(html, /href="https:\/\/mat\.shukelabs\.com"/);
  assert.doesNotMatch(html, /sold on this site/);
});

// Issue #186 AC1/AC2 — the seller-of-record copy and both Polar legal links
// are contractually pinned in the built terms page.
test('terms-of-sale names Polar and links its buyer/refund terms', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('terms', 'index.html');
  assert.match(html, /Polar Software Inc\.[\s\S]*merchant and seller of record/);
  assert.match(html, /Polar's buyer terms/);
  assert.match(html, /Polar's refund policy/);
  const polarLinks = html.match(/href="https:\/\/polar\.sh\/legal\/checkout-buyer-terms"/g) ?? [];
  assert.equal(polarLinks.length, 2, 'buyer terms and refund policy must both link to Polar');
});

test('terms-of-sale keeps LemonSqueezy only for pre-switch purchases', () => {
  const source = readFileSync(join(root, 'src', 'pages', 'terms.astro'), 'utf8');
  const lemonMatches = source.match(/lemon/gi) ?? [];
  assert.equal(lemonMatches.length, 1, 'LemonSqueezy must appear once in the terms source');
  assert.match(
    source,
    /Purchases made before the switch to Polar were sold by LemonSqueezy under its buyer\s+terms\./,
  );
});

// Returns the HTML between a heading and the next one matching `endTag`, so copy
// that drifts under the wrong heading fails (issue #220). Tags are stripped and
// whitespace collapsed for copy checks; link checks use the raw HTML.
function sectionPart(html, id, endTag) {
  const parts = html.split(new RegExp(`<h[23][^>]*\\bid="${id}"[^>]*>`));
  assert.equal(parts.length, 2, `#${id} must exist exactly once`);
  const end = parts[1].search(endTag);
  assert.notEqual(end, -1, `#${id} must be followed by another section`);
  return parts[1].slice(0, end);
}
const plainText = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('terms-of-sale covers every product and limits "no recurring charge" to My AI Team', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('terms', 'index.html');
  const sale = plainText(sectionPart(html, 'terms-of-sale', /<h2\b/));
  assert.match(sale, /products sold through Polar: My AI Team *, Rewind and our e-books/);
  assert.doesNotMatch(sale, /The paid products are/);
  assert.match(sectionPart(html, 'terms-of-sale', /<h2\b/), /href="\/happynotes\/terms\/"/);
  assert.match(sectionPart(html, 'terms-of-sale', /<h2\b/), /href="\/newwords\/terms\/"/);
  assert.match(plainText(sectionPart(html, 'refund-policy', /<h2\b/)), /This policy covers My AI Team, Rewind and our e-books/);
  const mat = plainText(sectionPart(html, 'my-ai-team-terms', /<h[23]\b/));
  assert.match(mat, /one-time Personal Copy purchase/);
  assert.match(mat, /there is no recurring charge/);
  assert.equal(plainText(html).match(/no recurring charge/gi).length, 1);
});

test('Rewind terms state price, renewal, cancellation, devices, end of subscription and refunds', { skip: !hasDist && 'dist/ not built' }, () => {
  const part = sectionPart(read('terms', 'index.html'), 'rewind-terms', /<h[23]\b/);
  const rewind = plainText(part);
  assert.match(rewind, /USD 5\.00 per month/);
  assert.match(rewind, /USD 49\.99 per year/);
  assert.match(rewind, /renews automatically/);
  assert.match(rewind, /7-day free trial *, once per customer/);
  assert.match(rewind, /When the trial ends, the price of your plan is charged automatically/);
  assert.match(rewind, /If you cancel before then in the Polar customer portal, you pay nothing and your access ends with the trial/);
  assert.match(rewind, /cancel at any time in the Polar customer portal/);
  assert.match(rewind, /keep access until the end of the period you have paid for/);
  assert.match(rewind, /up to five devices/);
  assert.match(rewind, /choose Deactivate/);
  assert.match(rewind, /keeps working on devices that are already activated/);
  assert.match(rewind, /no longer receive updates/);
  assert.match(rewind, /cannot activate Rewind on any device/);
  assert.match(part, /href="#refund-policy"/);
});

test('refund policy states the guarantee for each product', { skip: !hasDist && 'dist/ not built' }, () => {
  const refund = plainText(sectionPart(read('terms', 'index.html'), 'refund-policy', /<h2\b/));
  assert.match(refund, /14-day money-back guarantee/);
  assert.match(refund, /My AI Team: request a refund within 14 days of purchase/);
  assert.match(refund, /Rewind: the guarantee covers the first payment of your first Rewind subscription/);
  assert.match(refund, /within 14 days of that payment/);
  assert.match(refund, /Renewals are not refunded/);
  assert.match(refund, /E-books: request a refund within 14 days of purchase/);
  assert.match(refund, /Nothing here limits rights you have under mandatory law/);
});

test('Chinese readers: a buy link for each book, its price and the refund policy', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('products', 'chinese-readers', 'index.html');
  const checkouts = new Set(html.match(/https:\/\/buy\.polar\.sh\/polar_cl_\w+/g));
  assert.equal(checkouts.size, 2, 'one checkout per book');
  assert.match(html, /Buy Lu Xun, USD 3\.99/);
  assert.match(html, /Buy Zhu Ziqing, USD 3\.99/);
  assert.match(html, /href="\/terms#refund-policy"/);
  assert.match(read('index.html'), /href="\/products\/chinese-readers"/);
});

// AC2/AC7 — source-level deletion constraints, enforced on the tree rather
// than the build output, so re-adding a removed file or reference fails here
// even if the build still succeeds.
test('removed sales source files stay deleted', () => {
  for (const f of ['src/config/pricing.ts', 'src/pages/pricing.astro', 'src/pages/products/my-ai-team.astro', 'src/pages/products/my-ai-team/how-it-works.astro', 'src/pages/products/my-ai-team/session-modes.astro']) {
    assert.equal(existsSync(join(root, f)), false, `${f} must stay deleted`);
  }
});

// grep exits 0 when it finds matches and 1 when it finds none; here "none"
// is the passing state, so collapse both into a result instead of letting
// execFileSync throw on rc 1.
function grepSearch(args) {
  try {
    return { rc: 0, out: execFileSync('grep', args, { encoding: 'utf8' }) };
  } catch (e) {
    return { rc: e.status, out: e.stdout ?? '' };
  }
}

test('src carries no checkout link', () => {
  const { rc, out } = grepSearch(['-rl', 'lemonsqueezy.com/checkout', join(root, 'src')]);
  if (rc === 0) assert.fail(`lemonsqueezy.com/checkout found in:\n${out.trim()}`);
  assert.equal(rc, 1, `grep failed (rc ${rc})`);
});

test('no products/my-ai-team route reference outside blog content', () => {
  const { rc, out } = grepSearch([
    '-rn',
    'products/my-ai-team',
    join(root, 'src'),
    join(root, 'docs'),
    join(root, 'README.md'),
    '--exclude-dir=blog',
  ]);
  if (rc === 0) assert.fail(`stale route references found:\n${out.trim()}`);
  assert.equal(rc, 1, `grep failed (rc ${rc})`);
});

// Issue #218: my-ai-team is a private repository, so a link to it is a 404 for
// readers. Posts cite it as plain text. GitHub paths are case-insensitive, hence
// -i; the trailing boundary leaves other my-ai-team-* repositories alone.
test('content carries no link to the private my-ai-team repository', () => {
  const { rc, out } = grepSearch([
    '-rniE',
    'github\\.com/SHUKE-LABS/my-ai-team([/)#?]|$)',
    join(root, 'src', 'content'),
  ]);
  if (rc === 0) assert.fail(`private repository links found:\n${out.trim()}`);
  assert.equal(rc, 1, `grep failed (rc ${rc})`);
});

// The blog index lists each project's posts newest first.
test('blog index: posts within each project group are newest first', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('blog', 'index.html');
  const groups = html.split('<section>').slice(1);
  assert.ok(groups.length > 0, 'expected at least one project group');
  for (const group of groups) {
    const dates = [...group.matchAll(/<time datetime="([^"]+)"/g)].map((m) => Date.parse(m[1]));
    for (let i = 1; i < dates.length; i++) {
      assert.ok(dates[i] <= dates[i - 1], `post ${i} (${new Date(dates[i]).toISOString()}) is newer than the one above it`);
    }
  }
});

// Issue #188 AC2 — every local zhVersion pair gets a bidirectional language
// switcher. The pairs come from source frontmatter so this covers all current
// and future companions without adding test-only content.
test('blog language switcher: local zhVersion pairs link in both directions', { skip: !hasDist && 'dist/ not built' }, () => {
  assert.ok(localZhPairs.length > 0, 'expected at least one local zhVersion pair');
  for (const { parent, companion } of localZhPairs) {
    const parentHtml = read('blog', parent, 'index.html');
    const companionHtml = read('blog', companion, 'index.html');
    assert.match(
      parentHtml,
      languageLinkPattern(`/blog/${companion}`, '中文版'),
      `${parent} must link to ${companion}`,
    );
    assert.match(
      companionHtml,
      languageLinkPattern(`/blog/${parent}`, 'English'),
      `${companion} must link back to ${parent}`,
    );
  }
});

// Issue #252 — the byline follows the post's language.
test('blog posts: byline date and reading time match the post language', { skip: !hasDist && 'dist/ not built' }, () => {
  const byline = (id) => {
    const html = read('blog', id, 'index.html');
    const match = html.match(/<time datetime="([^"]+)"[^>]*>([^<]+)<\/time>\s*<span[^>]*>[^<]*<\/span>\s*<span[^>]*>([^<]+)<\/span>/);
    assert.ok(match, `${id} byline found`);
    const [, datetime, date, reading] = match;
    return { datetime, date, reading };
  };

  const zh = byline('oncall-agent-zh');
  assert.equal(zh.datetime, '2026-12-19T00:00:00.000Z');
  assert.equal(zh.date, '2026年12月19日');
  assert.match(zh.reading, /^约 [1-9]\d* 分钟读完$/);

  const en = byline('oncall-agent');
  assert.equal(en.datetime, '2026-12-19T00:00:00.000Z');
  assert.equal(en.date, 'Dec 19, 2026');
  assert.match(en.reading, /^[1-9]\d* min read$/);

  for (const { id } of blogPosts.filter(({ lang }) => lang === 'zh')) {
    const { date, reading } = byline(id);
    assert.match(date, /^\d{4}年\d{1,2}月\d{1,2}日$/, `${id} date`);
    assert.match(reading, /^约 [1-9]\d* 分钟读完$/, `${id} reading time`);
  }
});

// Issue #188 AC4 — local Chinese companions stay out of every listing surface.
test('blog listings omit local zhVersion companions', { skip: !hasDist && 'dist/ not built' }, () => {
  const tagRoot = join(dist, 'blog', 'tags');
  const tagPages = readdirSync(tagRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ['blog', 'tags', entry.name, 'index.html']);
  assert.ok(tagPages.length > 0, 'expected at least one tag page');

  const listingPages = [
    ['blog', 'index.html'],
    ...tagPages,
    ['rss.xml'],
  ].map((path) => ({ path, html: read(...path) }));

  for (const { companion } of localZhPairs) {
    const slug = new RegExp(escapeRegex(companion));
    for (const { path, html } of listingPages) {
      assert.doesNotMatch(html, slug, `${path.join('/')} must omit ${companion}`);
    }
  }
});

// Issue #219 — link-preview services do not render SVG, so every page needs a
// raster og:image that exists. The fixed size and alt text describe the default
// image only; a page that passes its own `image` must not declare them.
test('social preview: every page has a raster og:image that exists in dist', { skip: !hasDist && 'dist/ not built' }, () => {
  const defaultImage = 'https://shukelabs.com/images/og-default.png';
  const metaValues = (html, key) =>
    [...html.matchAll(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`, 'g'))].map((m) => m[1]);

  const pages = readdirSync(dist, { recursive: true }).filter((path) => path.endsWith('.html'));
  assert.ok(pages.length > 0, 'expected built HTML pages');

  for (const page of pages) {
    const html = read(page);
    const images = metaValues(html, 'og:image');
    assert.equal(images.length, 1, `${page}: expected one og:image`);
    const [image] = images;
    assert.ok(image.startsWith('https://shukelabs.com/'), `${page}: og:image must be an absolute site URL: ${image}`);
    const { pathname } = new URL(image);
    assert.doesNotMatch(pathname, /\.svg$/i, `${page}: og:image must not be an SVG`);
    const file = join(dist, decodeURIComponent(pathname));
    assert.ok(existsSync(file) && statSync(file).isFile(), `${page}: og:image is missing from dist: ${pathname}`);
    assert.deepEqual(metaValues(html, 'twitter:image'), [image], `${page}: twitter:image must match og:image`);

    const isDefault = image === defaultImage;
    const expected = {
      'og:image:width': isDefault ? ['1200'] : [],
      'og:image:height': isDefault ? ['630'] : [],
      'og:image:alt': isDefault ? ['SHUKE Labs — Build more, struggle less.'] : [],
    };
    for (const [key, values] of Object.entries(expected)) {
      assert.deepEqual(metaValues(html, key), values, `${page}: ${key}`);
    }
  }

  for (const page of ['index.html', ...blogPosts.map(({ id }) => join('blog', id, 'index.html'))]) {
    assert.deepEqual(metaValues(read(page), 'og:image'), [defaultImage], `${page} must use the default image`);
  }

  const png = readFileSync(join(dist, 'images', 'og-default.png'));
  assert.equal(png.toString('latin1', 0, 8), '\x89PNG\r\n\x1a\n', 'default image must be a PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

// Issue #221 — Credential Gateway is licensed under BSL 1.1, which is not an
// open source licence, so its page must say so and link to the licence text.
test('Credential Gateway: badged Source-available, names BSL 1.1, links the licence', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('products', 'credential-gateway', 'index.html');
  assert.match(html, /<span[^>]*>\s*Source-available\s*<\/span>/, 'expected the Source-available badge');
  assert.match(html, /BSL 1\.1/, 'must name BSL 1.1');
  assert.ok(
    html.includes('href="https://github.com/SHUKE-LABS/credential-gateway/blob/main/LICENSE"'),
    'must link to the licence file',
  );
  assert.doesNotMatch(html, /open[\s-]source/i, 'must not be called open source');
});

// Issue #235 — people decide to pay on the Rewind page, so it must name every
// supported source, limit forking to Claude Code, and say before the download
// links that the app does not open without a license key.
test('Rewind page: supported sources, Claude Code-only fork, search, license before download', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('products', 'rewind', 'index.html');

  const sources = plainText(sectionPart(html, 'supported-sessions', /<h2\b/));
  for (const source of ['Claude Code', 'GitHub Copilot CLI', 'VS Code Copilot Chat', 'Codex', 'OpenCode', 'Pi', 'Freebuff', 'Grok']) {
    assert.match(sources, new RegExp(`\\b${source}\\b`), `Supported sessions must name ${source}`);
  }

  assert.doesNotMatch(plainText(html), /Fork any session/i);
  const features = plainText(sectionPart(html, 'features', /<h2\b/));
  assert.match(features, /Fork a Claude Code session/);
  assert.match(features, /Search your whole session history/);

  const buy = sectionPart(html, 'get-rewind', /<h2\b/);
  assert.ok(buy.includes('href="https://buy.polar.sh/polar_cl_p0rgpirU9dZhUUyNdt9iCirPFAy51NWhQPITP1zQPEf"'), 'checkout link');
  assert.match(plainText(buy), /Monthly — USD 5\.00 .*Yearly — USD 49\.99/);
  assert.match(plainText(buy), /Free for 7 days, then the plan.s price is charged automatically\. Cancel before then in the Polar customer portal and pay nothing/);

  const download = sectionPart(html, 'download', /<h2\b/);
  const firstLink = download.indexOf('href="https://upgrade.rewind.shukelabs.com/');
  assert.notEqual(firstLink, -1, 'download links found');
  const beforeLinks = download.slice(0, firstLink);
  assert.doesNotMatch(plainText(html), /no trial/i);
  assert.match(plainText(beforeLinks), /needs a license key to open/);
  assert.match(beforeLinks, /href="#get-rewind"/);
  for (const file of ['Rewind-x64.dmg', 'Rewind-x64-setup.exe', 'Rewind-x86_64.AppImage', 'Rewind-aarch64.AppImage']) {
    assert.ok(download.includes(`href="https://upgrade.rewind.shukelabs.com/download/${file}"`), `download link for ${file}`);
  }

  // Issue #244 — each Linux link names its processors, the common PC build first.
  const linuxLinks = [...download.matchAll(/<a\b[^>]*href="[^"]*\/(Rewind-[^"\/]+\.AppImage)"[^>]*>(.*?)<\/a>/gs)]
    .map(([, file, label]) => [file, plainText(label)]);
  assert.deepEqual(linuxLinks.map(([file]) => file), ['Rewind-x86_64.AppImage', 'Rewind-aarch64.AppImage']);
  assert.match(linuxLinks[0][1], /Intel or AMD/);
  assert.match(linuxLinks[1][1], /\bARM\b/);
});

// Issue #251 — the page must match the released app: what Speak does and where
// it runs, the speech privacy note, and only the builds a visitor can get today.
// The text is the shuke-approved store text (SHUKE-LABS/growth listings/newwords-2026-12-27).
test('New Words page: Speak limits, privacy, Google Play first, no App Store link yet', { skip: !hasDist && 'dist/ not built' }, () => {
  const html = read('products', 'newwords', 'index.html');
  const article = html.match(/<article\b[\s\S]*?<\/article>/)?.[0] ?? '';
  assert.ok(article, 'article found');
  const text = plainText(article);

  assert.match(text, /Saying it back works in the phone app, not on the web/);
  assert.match(text, /checks the words you said, not your pronunciation/);
  assert.match(text, /speech recognizer, which may send audio to the platform vendor/);
  assert.match(text, /Premium is bought in the iPhone or Android app, not on the web/);
  assert.ok(article.includes('href="/newwords/privacy/"'), 'privacy policy link');
  assert.ok(article.includes('href="/newwords/terms/"'), 'terms link');
  assert.ok(article.includes('href="/vocabulary-apps-own-words/"'), 'link to the own-words comparison');

  // It cannot claim to keep the user's own sentence: it saves an AI explanation.
  assert.doesNotMatch(text, /saved immediately/i);
  const keepsOwnSentence = /\bsentences?\b[^.;]{0,20}?\b(you|users?|learners?)\b[^.;]{0,20}?\b(hear|heard|see|saw|meet|met|read|find|found|encounter|encountered|came across)\b/i;
  for (const claim of ['the sentence you first heard them in', 'the sentence where the user met a word', 'sentences in which you encountered it']) {
    assert.match(claim, keepsOwnSentence);
  }
  assert.doesNotMatch(text, keepsOwnSentence);

  // Every outside link is pinned: on Google Play since 2026-12-30, and no App
  // Store link until Apple approves the iPhone app.
  const outside = [...article.matchAll(/href="(https?:[^"]+)"/g)].map(([, href]) => href);
  assert.deepEqual(outside, [
    'https://play.google.com/store/apps/details?id=com.shukebeta.newwords',
    'https://newwords.shukebeta.com',
    'https://github.com/SHUKE-LABS/new_words/releases',
    'https://github.com/SHUKE-LABS/new_words',
  ]);
});

// The own-words comparison is built from one data file so a recheck edits only
// that file. Every app must carry a source, every source link must be on the
// page, and the page must say up front that we make New Words.
test('own-words comparison: built from its data file, sourced, discloses that New Words is ours', { skip: !hasDist && 'dist/ not built' }, () => {
  const data = JSON.parse(readFileSync(join(root, 'src', 'data', 'own-words-apps.json'), 'utf8'));
  assert.match(data.checked, /^\d{4}-\d{2}-\d{2}$/);
  const html = read('vocabulary-apps-own-words', 'index.html');
  const article = html.match(/<article\b[\s\S]*?<\/article>/)?.[0] ?? '';
  const text = plainText(article);

  assert.match(text.slice(0, 400), /We make New Words/);
  assert.ok(text.includes(`Checked ${data.checkedLabel}`), 'read date shown');
  for (const app of [data.ours, ...data.apps]) {
    assert.ok(app.sources.length > 0, `${app.name} has a source`);
    assert.ok(text.includes(app.name), `${app.name} on the page`);
    for (const src of app.sources.filter((s) => /^https?:/.test(s))) {
      assert.ok(article.includes(`href="${src}"`), `source link ${src}`);
    }
  }
  // Two ways in for New Words until Apple approves the iPhone app.
  assert.match(article, /<a href="https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.shukebeta\.newwords"[^>]*class="own-words-button"/, 'Google Play button');
  assert.ok(article.includes('href="https://newwords.shukebeta.com"'), 'web app button');
  assert.doesNotMatch(article, /apps\.apple\.com\/[^"]*new-words/i);
});

// Issue #248 — the header is sticky, so the page needs a scroll offset taller
// than it, or an in-page link leaves its heading hidden behind the header.
test('in-page links: the scroll offset clears the sticky header', { skip: !hasDist && 'dist/ not built' }, () => {
  const headerHeight = 65; // h-16 plus a 1px border, src/components/Nav.astro
  const css = readdirSync(join(dist, '_astro'))
    .filter((file) => file.endsWith('.css'))
    .map((file) => read('_astro', file))
    .join('\n');
  const htmlRules = [...css.matchAll(/(?<=^|[{}])\s*html\s*\{([^}]*)\}/g)].map(([, body]) => body).join(';');
  const [, size, unit] = htmlRules.match(/scroll-padding-top:\s*([\d.]+)(rem|px)/) ?? [];
  assert.ok(size, 'the html rule must set scroll-padding-top');
  const offset = Number(size) * (unit === 'rem' ? 16 : 1);
  assert.ok(offset > headerHeight, `scroll-padding-top is ${offset}px, the header is ${headerHeight}px`);

  // A scroll margin on the target would add to the page offset.
  const products = read('index.html').match(/<section\b[^>]*id="products"[^>]*>/)?.[0];
  assert.ok(products, 'products section found');
  assert.doesNotMatch(products, /scroll-mt-/);
});
