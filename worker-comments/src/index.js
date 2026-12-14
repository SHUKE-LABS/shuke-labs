// Standalone Cloudflare Worker for the site's product comments.
//
// Comments are published as soon as they pass the Turnstile and rate-limit
// gates. The moderator seam is deliberately post-hoc: it can list live
// comments, remove one with an audit record, or mark one as handled
// after an issue has been filed. The Worker never files issues or sends mail.

const ALLOWED_ORIGINS = new Set([
  'https://shukelabs.com',
  'https://beta.shukelabs.com',
]);

const MAX_COMMENT_CHARS = 2000;
const MAX_DISPLAY_NAME_CHARS = 80;
const MAX_APP_VERSION_CHARS = 80;
const MAX_DELETE_REASON_CHARS = 500;
const MAX_ISSUE_URL_CHARS = 2000;
const MAX_TURNSTILE_TOKEN_CHARS = 4096;
const MAX_SUBMISSIONS_PER_HOUR = 3;
// A removed comment remains available to moderators for this long before its
// row, including its body, is physically purged.
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const RATE_LIMIT_RETENTION_MS = 24 * 60 * 60 * 1000;

function corsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...corsHeaders(origin),
    },
  });
}

function html(body, status) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    },
  });
}

// SHA-256 is used only for the rate-limit key. The raw client IP never enters
// the comments or moderation responses.
export async function sha256hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

// The comment body and display name are intentionally absent from this
// request. Turnstile receives the one-use challenge token only.
export async function verifyTurnstile(secret, token) {
  if (!secret || !token) return false;
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  try {
    const response = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      { method: 'POST', body: form },
    );
    const data = await response.json();
    return data.success === true;
  } catch {
    return false;
  }
}

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function internalAuthorized(request, env) {
  const header = request.headers.get('Authorization') || '';
  return Boolean(env.INTERNAL_SECRET) && header === `Bearer ${env.INTERNAL_SECRET}`;
}

function commentSlug(pathname) {
  const match = pathname.match(/^\/comments\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    const slug = decodeURIComponent(match[1]);
    return slug && !slug.includes('/') && slug.length <= 100 ? slug : null;
  } catch {
    return null;
  }
}

function deletionId(pathname) {
  const match = pathname.match(/^\/internal\/deletions\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    const id = decodeURIComponent(match[1]);
    return id && !id.includes('/') && id.length <= 100 ? id : null;
  } catch {
    return null;
  }
}

function hourBucket(date = new Date()) {
  return date.toISOString().slice(0, 13);
}

// The UPSERT and cap check happen in one D1 statement. A failed UPDATE branch
// returns no row, so concurrent requests cannot all pass a read-then-write
// check at the boundary.
export async function takeRateSlot(env, scope, hour) {
  const row = await env.DB.prepare(
    'INSERT INTO rate_limits (scope, hour, count) VALUES (?, ?, 1) ' +
      'ON CONFLICT(scope, hour) DO UPDATE SET count = count + 1 ' +
      'WHERE count < ? RETURNING count',
  )
    .bind(scope, hour, MAX_SUBMISSIONS_PER_HOUR)
    .first();
  return row?.count ?? null;
}

function publicComment(row) {
  return {
    id: row.id,
    slug: row.slug,
    displayName: row.display_name,
    body: row.body,
    createdAt: row.created_at,
  };
}

function moderatorComment(row) {
  return {
    id: row.id,
    slug: row.slug,
    displayName: row.display_name,
    appVersion: row.app_version || null,
    body: row.body,
    createdAt: row.created_at,
    handledAt: row.handled_at || null,
    issueUrl: row.issue_url || null,
  };
}

function removedComment(row) {
  return {
    ...moderatorComment(row),
    deletedAt: row.deleted_at,
    deletedReason: row.deleted_reason,
  };
}

function auditShell(recordId = '') {
  const safeRecordId = escapeHtml(recordId);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Comments moderation</title>
<style>
  :root{color-scheme:light}
  body{font:16px/1.55 system-ui,sans-serif;color:#111827;background:#f9fafb;margin:0;padding:2rem 1rem}
  main{max-width:900px;margin:0 auto}
  section,form{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:1rem;margin-top:1rem}
  h1{font-size:1.5rem;margin:0}
  h2{font-size:1.1rem;margin:0 0 .75rem}
  label{display:block;font-weight:600}
  input,button{font:inherit}
  input{box-sizing:border-box;width:100%;margin-top:.35rem;padding:.55rem;border:1px solid #d1d5db;border-radius:7px}
  button{border:0;border-radius:7px;padding:.55rem .8rem;background:#4f46e5;color:#fff;cursor:pointer}
  button.secondary{background:#374151}
  button.danger{background:#b91c1c}
  button:disabled{opacity:.55;cursor:wait}
  .card{border-top:1px solid #e5e7eb;padding:1rem 0}
  .card:first-child{border-top:0;padding-top:0}
  .meta{font-size:.85rem;color:#6b7280}
  .body{white-space:pre-wrap;overflow-wrap:anywhere;margin:.5rem 0}
  .actions{display:grid;gap:.5rem;grid-template-columns:1fr auto;margin-top:.75rem}
  .actions button{align-self:end}
  .empty{color:#6b7280}
  [hidden]{display:none!important}
</style>
</head>
<body data-record-id="${safeRecordId}">
<main>
  <h1>Comments moderation</h1>
  <form id="auth-form" method="post" action="/audit">
    <label for="secret">Moderator secret</label>
    <input id="secret" type="password" autocomplete="new-password" required>
    <button type="submit" style="margin-top:.75rem">Load</button>
    <p id="status" class="meta" role="status" aria-live="polite"></p>
  </form>
  <div id="moderation-view">
    <section><h2>Live, unhandled comments</h2><div id="unhandled"></div></section>
    <section><h2>Handled comments</h2><div id="handled"></div></section>
    <section><h2>Removed comments</h2><div id="removed"></div></section>
    <section><h2>Deletion records</h2><div id="deletions"></div></section>
  </div>
  <section id="record-view" hidden><h2>Deletion record</h2><div id="record"></div></section>
</main>
<script>
(() => {
  const form = document.getElementById('auth-form');
  const secret = document.getElementById('secret');
  const status = document.getElementById('status');
  const moderationView = document.getElementById('moderation-view');
  const recordView = document.getElementById('record-view');
  const recordId = document.body.dataset.recordId || '';

  function setStatus(message, error) {
    status.textContent = message;
    status.style.color = error ? '#b91c1c' : '';
  }

  function text(tag, value, className) {
    const node = document.createElement(tag);
    node.textContent = value == null ? '' : String(value);
    if (className) node.className = className;
    return node;
  }

  async function api(path, options) {
    const headers = new Headers((options && options.headers) || {});
    headers.set('Authorization', 'Bearer ' + secret.value);
    if (options && options.body) headers.set('Content-Type', 'application/json');
    const response = await fetch(path, Object.assign({}, options || {}, { headers }));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || 'Request failed.');
    return data;
  }

  function empty(container, message) {
    container.replaceChildren(text('p', message, 'empty'));
  }

  function commentCard(comment, handled) {
    const card = document.createElement('article');
    card.className = 'card';
    card.append(text('div', comment.slug + ' · ' + comment.id, 'meta'));
    card.append(text('div', (comment.displayName || 'Anonymous') + ' · ' + comment.createdAt, 'meta'));
    card.append(text('div', 'App version/build: ' + (comment.appVersion || 'Not provided'), 'meta'));
    card.append(text('p', comment.body, 'body'));
    if (handled) {
      const link = text('a', comment.issueUrl || 'issue URL missing');
      if (comment.issueUrl) {
        link.href = comment.issueUrl;
        link.target = '_blank';
        link.rel = 'noopener';
      }
      card.append(text('div', 'Handled: ', 'meta'));
      card.append(link);
    }

    const actions = document.createElement('div');
    actions.className = 'actions';
    const reason = document.createElement('input');
    reason.placeholder = 'Deletion reason (required if deleting)';
    reason.maxLength = 500;
    const issueUrl = document.createElement('input');
    issueUrl.placeholder = 'Issue URL (required if handling)';
    issueUrl.type = 'url';
    const deleteButton = document.createElement('button');
    deleteButton.className = 'danger';
    deleteButton.textContent = 'Delete';
    const handleButton = document.createElement('button');
    handleButton.className = 'secondary';
    handleButton.textContent = 'Mark handled';
    const controls = document.createElement('div');
    controls.style.display = 'grid';
    controls.style.gap = '.5rem';
    controls.append(reason, issueUrl);
    actions.append(controls, deleteButton);
    if (!handled) actions.append(handleButton);
    else issueUrl.hidden = true;
    // The action row is intentionally simple and usable on a phone.
    card.append(actions);

    deleteButton.addEventListener('click', async () => {
      const value = reason.value.trim();
      if (!value) { setStatus('Enter a deletion reason first.', true); return; }
      deleteButton.disabled = true;
      try {
        await api('/internal/delete', { method: 'POST', body: JSON.stringify({ id: comment.id, reason: value }) });
        setStatus('Comment deleted and recorded.', false);
        await loadModeration();
      } catch (error) {
        setStatus(error.message, true);
        deleteButton.disabled = false;
      }
    });

    handleButton.addEventListener('click', async () => {
      const value = issueUrl.value.trim();
      if (!value) { setStatus('Enter the issue URL first.', true); return; }
      handleButton.disabled = true;
      try {
        await api('/internal/handle', { method: 'POST', body: JSON.stringify({ id: comment.id, issueUrl: value }) });
        setStatus('Comment marked handled.', false);
        await loadModeration();
      } catch (error) {
        setStatus(error.message, true);
        handleButton.disabled = false;
      }
    });
    return card;
  }

  function deletionCard(deletion) {
    const card = document.createElement('article');
    card.className = 'card';
    card.append(text('div', deletion.slug + ' · ' + deletion.commentId, 'meta'));
    card.append(text('div', deletion.reason + ' · deleted ' + deletion.deletedAt, 'meta'));
    const link = document.createElement('a');
    link.href = '/audit/deletions/' + encodeURIComponent(deletion.commentId);
    link.textContent = 'Open stable record';
    card.append(link);
    return card;
  }

  function removedCommentCard(comment) {
    const card = document.createElement('article');
    card.className = 'card';
    card.append(text('div', comment.slug + ' · ' + comment.id, 'meta'));
    card.append(text('div', (comment.displayName || 'Anonymous') + ' · ' + comment.createdAt, 'meta'));
    card.append(text('div', 'App version/build: ' + (comment.appVersion || 'Not provided'), 'meta'));
    card.append(text('div', comment.deletedReason + ' · removed ' + comment.deletedAt, 'meta'));
    card.append(text('p', comment.body, 'body'));
    return card;
  }

  function renderList(data) {
    const unhandled = document.getElementById('unhandled');
    const handled = document.getElementById('handled');
    const removed = document.getElementById('removed');
    const deletions = document.getElementById('deletions');
    unhandled.replaceChildren();
    handled.replaceChildren();
    removed.replaceChildren();
    deletions.replaceChildren();
    if (!data.unhandled.length) empty(unhandled, 'No unhandled comments.');
    else data.unhandled.forEach((comment) => unhandled.append(commentCard(comment, false)));
    if (!data.handled.length) empty(handled, 'No handled comments.');
    else data.handled.forEach((comment) => handled.append(commentCard(comment, true)));
    if (!data.removed.length) empty(removed, 'No recently removed comments.');
    else data.removed.forEach((comment) => removed.append(removedCommentCard(comment)));
    if (!data.deletions.length) empty(deletions, 'No deletion records.');
    else data.deletions.forEach((deletion) => deletions.append(deletionCard(deletion)));
  }

  function renderRecord(record) {
    const container = document.getElementById('record');
    container.replaceChildren();
    container.append(text('div', record.slug + ' · ' + record.commentId, 'meta'));
    container.append(text('div', record.reason + ' · deleted ' + record.deletedAt, 'meta'));
  }

  async function loadModeration() {
    try {
      const data = await api('/internal/moderation');
      renderList(data);
      setStatus('Loaded.', false);
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  async function loadRecord() {
    try {
      const data = await api('/internal/deletions/' + encodeURIComponent(recordId));
      renderRecord(data.deletion);
      setStatus('Loaded.', false);
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (recordId) loadRecord();
    else loadModeration();
  });
  if (recordId) {
    moderationView.hidden = true;
    recordView.hidden = false;
  }
})();
</script>
</body>
</html>`;
}

export async function cleanupExpired(env, now = new Date()) {
  const cutoff = new Date(now.getTime() - RETENTION_MS).toISOString();
  const rateLimitCutoff = hourBucket(new Date(now.getTime() - RATE_LIMIT_RETENTION_MS));
  const results = await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM comments WHERE deleted_at IS NOT NULL AND deleted_at <= ?',
    ).bind(cutoff),
    env.DB.prepare('DELETE FROM rate_limits WHERE hour < ?').bind(rateLimitCutoff),
  ]);
  return {
    comments: results[0]?.meta?.changes || 0,
    rateLimits: results[1]?.meta?.changes || 0,
  };
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const { pathname } = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (pathname === '/audit' || pathname === '/audit/') {
      return request.method === 'GET'
        ? html(auditShell(), 200)
        : html('Method not allowed', 405);
    }

    const auditRecordMatch = pathname.match(/^\/audit\/deletions\/([^/]+)\/?$/);
    if (auditRecordMatch && request.method === 'GET') {
      let id;
      try {
        id = decodeURIComponent(auditRecordMatch[1]);
      } catch {
        id = '';
      }
      return html(auditShell(id), 200);
    }

    const record = deletionId(pathname);
    if (record) {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
      if (!internalAuthorized(request, env)) return json({ error: 'unauthorized' }, 401);
      const row = await env.DB.prepare(
        'SELECT comment_id, slug, reason, deleted_at FROM moderation_log WHERE comment_id = ?',
      )
        .bind(record)
        .first();
      if (!row) return json({ error: 'not found' }, 404);
      return json({
        deletion: {
          commentId: row.comment_id,
          slug: row.slug,
          reason: row.reason,
          deletedAt: row.deleted_at,
        },
      }, 200);
    }

    if (pathname === '/internal/moderation') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
      if (!internalAuthorized(request, env)) return json({ error: 'unauthorized' }, 401);
      const [unhandled, handled, removed, deletions] = await Promise.all([
        env.DB.prepare(
          'SELECT id, slug, created_at, display_name, app_version, body FROM comments ' +
            'WHERE deleted_at IS NULL AND handled_at IS NULL ORDER BY created_at ASC',
        ).all(),
        env.DB.prepare(
          'SELECT id, slug, created_at, display_name, app_version, body, handled_at, issue_url FROM comments ' +
            'WHERE deleted_at IS NULL AND handled_at IS NOT NULL ORDER BY handled_at DESC',
        ).all(),
        env.DB.prepare(
          'SELECT id, slug, created_at, display_name, app_version, body, handled_at, issue_url, deleted_at, deleted_reason ' +
            'FROM comments WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC',
        ).all(),
        env.DB.prepare(
          'SELECT comment_id, slug, reason, deleted_at FROM moderation_log ORDER BY deleted_at DESC',
        ).all(),
      ]);
      return json({
        unhandled: (unhandled.results || []).map(moderatorComment),
        handled: (handled.results || []).map(moderatorComment),
        removed: (removed.results || []).map(removedComment),
        deletions: (deletions.results || []).map((row) => ({
          commentId: row.comment_id,
          slug: row.slug,
          reason: row.reason,
          deletedAt: row.deleted_at,
        })),
      }, 200);
    }

    if (pathname === '/internal/delete') {
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
      if (!internalAuthorized(request, env)) return json({ error: 'unauthorized' }, 401);
      const body = await readJson(request);
      const id = cleanText(body?.id);
      const reason = cleanText(body?.reason);
      if (!id || id.length > 100 || !reason || reason.length > MAX_DELETE_REASON_CHARS) {
        return json({ error: 'malformed', message: 'Comment id and deletion reason are required.' }, 400);
      }

      const deletedAt = new Date().toISOString();
      const results = await env.DB.batch([
        env.DB.prepare(
          'INSERT INTO moderation_log (comment_id, slug, reason, deleted_at) ' +
            'SELECT id, slug, ?, ? FROM comments WHERE id = ? AND deleted_at IS NULL',
        ).bind(reason, deletedAt, id),
        env.DB.prepare(
          'UPDATE comments SET deleted_at = ?, deleted_reason = ? ' +
            'WHERE id = ? AND deleted_at IS NULL',
        ).bind(deletedAt, reason, id),
      ]);
      if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) {
        return json({ error: 'not found', message: 'That comment is already gone.' }, 404);
      }
      const deletionUrl = new URL(`/audit/deletions/${encodeURIComponent(id)}`, request.url).href;
      return json({ id, deletedAt, deletionUrl }, 200);
    }

    if (pathname === '/internal/handle') {
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
      if (!internalAuthorized(request, env)) return json({ error: 'unauthorized' }, 401);
      const body = await readJson(request);
      const id = cleanText(body?.id);
      const issueUrl = cleanText(body?.issueUrl);
      let parsedUrl;
      try {
        parsedUrl = new URL(issueUrl);
      } catch {
        parsedUrl = null;
      }
      if (!id || id.length > 100 || !issueUrl || issueUrl.length > MAX_ISSUE_URL_CHARS || !parsedUrl || parsedUrl.protocol !== 'https:') {
        return json({ error: 'malformed', message: 'Provide an https issue URL.' }, 400);
      }
      const handledAt = new Date().toISOString();
      const result = await env.DB.prepare(
        'UPDATE comments SET handled_at = ?, issue_url = ? ' +
          'WHERE id = ? AND deleted_at IS NULL AND handled_at IS NULL',
      )
        .bind(handledAt, issueUrl, id)
        .run();
      if (!result.meta?.changes) {
        return json({ error: 'not found', message: 'That comment is missing or already handled.' }, 404);
      }
      return json({ id, handledAt, issueUrl }, 200);
    }

    const slug = commentSlug(pathname);
    if (slug) {
      if (request.method === 'GET') {
        // Public reads are intentionally open. The response contains only the
        // fields a reader needs; no IP hash or moderation metadata is exposed.
        const { results } = await env.DB.prepare(
          'SELECT id, slug, created_at, display_name, body FROM comments ' +
            'WHERE slug = ? AND deleted_at IS NULL ORDER BY created_at ASC',
        )
          .bind(slug)
          .all();
        return json({ slug, comments: (results || []).map(publicComment) }, 200, origin);
      }

      if (request.method === 'POST') {
        if (!origin || !ALLOWED_ORIGINS.has(origin)) {
          return json({ error: 'forbidden', message: 'Submit from the SHUKE Labs site.' }, 403, origin);
        }
        const body = await readJson(request);
        const comment = cleanText(body?.body);
        const displayName = cleanText(body?.displayName);
        const appVersion = cleanText(body?.appVersion);
        const token = cleanText(body?.turnstileToken);
        if (!comment) {
          return json({ error: 'malformed', message: 'Write a comment before submitting.' }, 400, origin);
        }
        if (
          comment.length > MAX_COMMENT_CHARS ||
          displayName.length > MAX_DISPLAY_NAME_CHARS ||
          appVersion.length > MAX_APP_VERSION_CHARS ||
          token.length > MAX_TURNSTILE_TOKEN_CHARS
        ) {
          return json({ error: 'malformed', message: 'Comment, display name, app version/build or anti-bot token is too long.' }, 400, origin);
        }
        if (!(await verifyTurnstile(env.TURNSTILE_SECRET, token))) {
          return json({ error: 'spam', message: 'Anti-bot check failed. Please retry.' }, 403, origin);
        }

        const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
        const ipHash = await sha256hex(`${ip}:${env.INTERNAL_SECRET || ''}`);
        const count = await takeRateSlot(env, `ip:${ipHash}`, hourBucket());
        if (count == null || count > MAX_SUBMISSIONS_PER_HOUR) {
          return json({ error: 'rate-limit', message: 'Hourly comment limit reached. Try again later.' }, 429, origin);
        }

        const now = new Date();
        const id = crypto.randomUUID();
        await env.DB.prepare(
          'INSERT INTO comments (id, slug, created_at, display_name, app_version, body) VALUES (?, ?, ?, ?, ?, ?)',
        )
          .bind(id, slug, now.toISOString(), displayName, appVersion || null, comment)
          .run();
        return json({ id, slug, status: 'published' }, 201, origin);
      }

      return json({ error: 'method not allowed' }, 405, origin);
    }

    return json({ error: 'not found' }, 404, origin);
  },

  async scheduled(_controller, env) {
    return cleanupExpired(env);
  },
};
