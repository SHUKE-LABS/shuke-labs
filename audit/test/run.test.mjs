import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Issue #237 — the real entrypoint and adapters, with a local intake Worker and
// stub `gh`/`claude` commands on PATH.
const RUN = fileURLToPath(new URL('../run.mjs', import.meta.url));

const GH = `#!/usr/bin/env node
const fs = require('node:fs');
fs.appendFileSync(process.env.STUB_CALLS, JSON.stringify({ cmd: 'gh', args: process.argv.slice(2), env: process.env }) + '\\n');
const db = process.env.STUB_ISSUES;
const issues = JSON.parse(fs.readFileSync(db, 'utf8'));
const args = process.argv.slice(2);
if (args[1] === 'list') {
  process.stdout.write(JSON.stringify(issues));
} else {
  const url = 'https://github.com/x/y/issues/' + (issues.length + 1);
  issues.push({ url, body: args[args.indexOf('--body') + 1], createdAt: new Date().toISOString() });
  fs.writeFileSync(db, JSON.stringify(issues));
  console.log(url);
}
`;

const CLAUDE = `#!/usr/bin/env node
const fs = require('node:fs');
fs.appendFileSync(process.env.STUB_CALLS, JSON.stringify({ cmd: 'claude', args: process.argv.slice(2), env: process.env }) + '\\n');
const prompt = fs.readFileSync(0, 'utf8');
if (prompt.includes('BREAK_THE_JUDGE')) process.exit(1);
console.log(JSON.stringify({ security: 'benign', scope: 'in-scope', value: 'worth', decision: 'accept', reason: 'good fit' }));
`;

const CREDENTIALS = {
  INTERNAL_SECRET: 'intake-secret',
  GH_TOKEN: 'gh-token',
  GITHUB_TOKEN: 'github-token',
  ANTHROPIC_BASE_URL: 'http://model.invalid',
  ANTHROPIC_AUTH_TOKEN: 'model-token',
};

async function audit(t, pending, filedIds = []) {
  const dir = mkdtempSync(join(tmpdir(), 'idea-audit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'gh'), GH, { mode: 0o755 });
  writeFileSync(join(dir, 'claude'), CLAUDE, { mode: 0o755 });

  const verdicts = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    if (req.url === '/internal/verdict') verdicts.push(JSON.parse(body));
    res.end(JSON.stringify({ pending }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const endpoint = `http://127.0.0.1:${server.address().port}`;

  const db = join(dir, 'issues.json');
  const callLog = join(dir, 'calls.jsonl');
  writeFileSync(callLog, '');
  const filed = filedIds.map((id, i) => ({
    url: `https://github.com/x/y/issues/${i + 1}`,
    body: `- Receipt: ${endpoint}/idea/${id}`,
    createdAt: '2026-01-01T00:00:00Z',
  }));
  writeFileSync(db, JSON.stringify(filed));

  const child = spawn(process.execPath, [RUN], {
    env: {
      ...process.env,
      PATH: `${dir}${delimiter}${process.env.PATH}`,
      IDEAS_ENDPOINT: endpoint,
      ...CREDENTIALS,
      HOME: dir,
      ACCEPTANCE_QUOTA: '3',
      AUDIT_MAX_ITEMS: '25',
      STUB_ISSUES: db,
      STUB_CALLS: callLog,
    },
  });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  const [code] = await once(child, 'close');
  const calls = readFileSync(callLog, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  return { code, output, verdicts, endpoint, dir, calls, issues: JSON.parse(readFileSync(db, 'utf8')) };
}

test('run.mjs exits 1 when an idea failed, after processing the rest', async (t) => {
  const r = await audit(t, [{ id: 'bad', input: 'BREAK_THE_JUDGE' }, { id: 'good', input: 'dark mode' }]);
  assert.equal(r.code, 1, r.output);
  assert.match(r.output, /accepted 1, .*failed 1/);
  assert.deepEqual(r.verdicts.map((v) => [v.id, v.decision]), [['good', 'accepted']]);
  assert.equal(r.issues.length, 1);
  assert.ok(r.issues[0].body.includes(`- Receipt: ${r.endpoint}/idea/good\n`));
});

test('run.mjs exits 0 and reuses an issue already filed for the idea', async (t) => {
  const r = await audit(t, [{ id: 'old', input: 'BREAK_THE_JUDGE' }, { id: 'new', input: 'dark mode' }], ['old']);
  assert.equal(r.code, 0, r.output);
  assert.deepEqual(r.verdicts.map((v) => [v.id, v.decision]), [['old', 'accepted'], ['new', 'accepted']]);
  assert.match(r.verdicts[0].authored_reason, /https:\/\/github\.com\/x\/y\/issues\/1\./);
  assert.equal(r.issues.length, 2, 'only the new idea is filed');
});

// Issue #261 — the judge reads text anyone can submit.
test('run.mjs starts the judge without tools, the intake secret or the GitHub tokens', async (t) => {
  const r = await audit(t, [{ id: 'new', input: 'dark mode' }]);
  assert.equal(r.code, 0, r.output);

  const judged = r.calls.filter((c) => c.cmd === 'claude');
  assert.equal(judged.length, 1);
  const [{ args, env }] = judged;
  assert.ok(args.includes('--tools'), `no --tools in ${JSON.stringify(args)}`);
  assert.equal(args[args.indexOf('--tools') + 1], '');

  for (const name of ['INTERNAL_SECRET', 'GH_TOKEN', 'GITHUB_TOKEN']) {
    assert.ok(!(name in env), `${name} reached the judge`);
  }
  assert.ok(env.PATH.startsWith(`${r.dir}${delimiter}`));
  assert.equal(env.HOME, r.dir);
  assert.equal(env.ANTHROPIC_BASE_URL, CREDENTIALS.ANTHROPIC_BASE_URL);
  assert.equal(env.ANTHROPIC_AUTH_TOKEN, CREDENTIALS.ANTHROPIC_AUTH_TOKEN);

  const gh = r.calls.filter((c) => c.cmd === 'gh');
  assert.ok(gh.some((c) => c.args[1] === 'create'), 'the accepted idea is filed');
  for (const c of gh) assert.equal(c.env.GH_TOKEN, CREDENTIALS.GH_TOKEN);
});
