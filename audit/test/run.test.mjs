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
const prompt = require('node:fs').readFileSync(0, 'utf8');
if (prompt.includes('BREAK_THE_JUDGE')) process.exit(1);
console.log(JSON.stringify({ security: 'benign', scope: 'in-scope', value: 'worth', decision: 'accept', reason: 'good fit' }));
`;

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
      INTERNAL_SECRET: 's',
      ACCEPTANCE_QUOTA: '3',
      AUDIT_MAX_ITEMS: '25',
      STUB_ISSUES: db,
    },
  });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  const [code] = await once(child, 'close');
  return { code, output, verdicts, endpoint, issues: JSON.parse(readFileSync(db, 'utf8')) };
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
