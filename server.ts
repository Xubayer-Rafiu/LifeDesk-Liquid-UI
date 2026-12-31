import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import {
  NOTION_SESSION_COOKIE_NAME,
  NOTION_STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteNotionSession,
  getNotionRedirectUri,
  getNotionSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveNotionSession,
} from './server/oauthHelpers.ts';
import { nearbyRelayRouter } from './server/nearbyRelay.ts';

dotenv.config();

const NOTION_AUTHORIZE_URL = 'https://api.notion.com/v1/oauth/authorize';
const NOTION_TOKEN_URL = 'https://api.notion.com/v1/oauth/token';
const NOTION_API_BASE = 'https://api.notion.com/v1';
const NOTION_API_VERSION = '2022-06-28';

const UUID_OR_ID_PATTERN = /^[a-zA-Z0-9-]+$/;

const app = express();
// Trust Nginx upstream TLS termination so Secure cookies work cleanly inside AI Studio iframe
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'lifedesk' });
});
app.use('/api/nearby', nearbyRelayRouter);

const SESSION_COOKIE_OPTS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function isNotionConfigured(): boolean {
  return Boolean(process.env['NOTION_CLIENT_ID'] && process.env['NOTION_CLIENT_SECRET']);
}

function notionHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    'Notion-Version': NOTION_API_VERSION,
    'Content-Type': 'application/json',
  };
}

function extractRichTextPlain(richText: unknown): string {
  if (!Array.isArray(richText)) return '';
  return richText
    .map((part) => (part && typeof part === 'object' ? String((part as { plain_text?: unknown }).plain_text ?? '') : ''))
    .join('');
}

function extractPageTitle(page: Record<string, unknown>): string {
  const properties = page['properties'];
  if (!properties || typeof properties !== 'object') return 'Untitled';
  for (const val of Object.values(properties as Record<string, unknown>)) {
    if (val && typeof val === 'object' && (val as { type?: string }).type === 'title') {
      const titleText = extractRichTextPlain((val as { title?: unknown }).title);
      if (titleText.trim()) return titleText.trim();
    }
  }
  return 'Untitled';
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function notionBlocksToSafeHtmlAndText(blocks: unknown[]): { html: string; plainText: string } {
  const htmlParts: string[] = [];
  const plainParts: string[] = [];

  for (const raw of blocks) {
    if (!raw || typeof raw !== 'object') continue;
    const block = raw as Record<string, unknown>;
    const type = typeof block['type'] === 'string' ? block['type'] : '';
    const data = block[type] as Record<string, unknown> | undefined;
    if (!data) continue;

    const text = extractRichTextPlain(data['rich_text']);
    if (!text.trim()) continue;
    const escaped = escapeHtmlText(text);

    switch (type) {
      case 'heading_1':
        htmlParts.push(`<h1>${escaped}</h1>`);
        plainParts.push(text);
        break;
      case 'heading_2':
        htmlParts.push(`<h2>${escaped}</h2>`);
        plainParts.push(text);
        break;
      case 'heading_3':
        htmlParts.push(`<h3>${escaped}</h3>`);
        plainParts.push(text);
        break;
      case 'bulleted_list_item':
        htmlParts.push(`<ul><li>${escaped}</li></ul>`);
        plainParts.push(`- ${text}`);
        break;
      case 'numbered_list_item':
        htmlParts.push(`<ol><li>${escaped}</li></ol>`);
        plainParts.push(`• ${text}`);
        break;
      case 'to_do': {
        const checked = Boolean(data['checked']);
        htmlParts.push(`<p>${checked ? '[x]' : '[ ]'} ${escaped}</p>`);
        plainParts.push(`${checked ? '[x]' : '[ ]'} ${text}`);
        break;
      }
      case 'quote':
        htmlParts.push(`<blockquote>${escaped}</blockquote>`);
        plainParts.push(`> ${text}`);
        break;
      case 'code':
        htmlParts.push(`<pre><code>${escaped}</code></pre>`);
        plainParts.push(text);
        break;
      default:
        htmlParts.push(`<p>${escaped}</p>`);
        plainParts.push(text);
        break;
    }
  }

  return {
    html: htmlParts.join('\n'),
    plainText: plainParts.join('\n'),
  };
}

// 1. Return Notion authorization URL + set browser-bound CSRF nonce cookie
app.get('/api/auth/notion/url', (_req, res) => {
  const clientId = process.env['NOTION_CLIENT_ID'];
  if (!clientId || !process.env['NOTION_CLIENT_SECRET']) {
    res.status(503).json({
      error: 'Notion OAuth is not configured yet. Add NOTION_CLIENT_ID and NOTION_CLIENT_SECRET in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(NOTION_STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_OPTS,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getNotionRedirectUri(),
    response_type: 'code',
    owner: 'user',
    state,
  });
  res.json({ url: `${NOTION_AUTHORIZE_URL}?${params.toString()}` });
});

// 2. Callback handler — register BOTH with and without trailing slash
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[NOTION_STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(NOTION_STATE_COOKIE_NAME, STATE_COOKIE_OPTS);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const clientId = process.env['NOTION_CLIENT_ID'] || '';
    const clientSecret = process.env['NOTION_CLIENT_SECRET'] || '';
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');

    const tokenResp = await fetch(NOTION_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getNotionRedirectUri(),
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      workspace_name?: string;
      workspace_id?: string;
      bot_id?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveNotionSession(sessionId, {
      accessToken: tokenData.access_token,
      workspaceName: tokenData.workspace_name || 'Notion Workspace',
      workspaceId: tokenData.workspace_id || '',
      botId: tokenData.bot_id || '',
    });

    res.cookie(NOTION_SESSION_COOKIE_NAME, sessionId, {
      ...SESSION_COOKIE_OPTS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Notion OAuth callback error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Notion token exchange failed'));
  }
});

// 3. Notion status check
app.get('/api/auth/notion/status', (req, res) => {
  const sid = req.cookies?.[NOTION_SESSION_COOKIE_NAME] as string | undefined;
  const session = getNotionSession(sid);
  res.json({
    configured: isNotionConfigured(),
    connected: Boolean(session),
    workspaceName: session?.workspaceName ?? null,
    redirectUri: getNotionRedirectUri(),
  });
});

// 4. Logout (Origin-checked CSRF guard)
app.post('/api/auth/notion/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[NOTION_SESSION_COOKIE_NAME] as string | undefined;
  deleteNotionSession(sid);
  res.clearCookie(NOTION_SESSION_COOKIE_NAME, SESSION_COOKIE_OPTS);
  res.json({ ok: true });
});

// 5. Search pages in connected Notion workspace
app.post('/api/notion/search', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[NOTION_SESSION_COOKIE_NAME] as string | undefined;
  const session = getNotionSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Notion is not connected.' });
    return;
  }

  const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 120) : '';
  const filterObj = req.body?.objectType === 'database' ? 'database' : 'page';

  try {
    const notionResp = await fetch(`${NOTION_API_BASE}/search`, {
      method: 'POST',
      headers: notionHeaders(session.accessToken),
      body: JSON.stringify({
        query: query || undefined,
        filter: { property: 'object', value: filterObj },
        page_size: 20,
      }),
    });

    if (!notionResp.ok) {
      res.status(notionResp.status === 401 ? 401 : 400).json({ error: 'Notion search failed.' });
      return;
    }

    const data = (await notionResp.json()) as { results?: Record<string, unknown>[] };
    const results = (data.results || []).map((item) => {
      const id = String(item['id'] || '');
      const lastEdited = typeof item['last_edited_time'] === 'string' ? item['last_edited_time'] : '';
      const url = typeof item['url'] === 'string' ? item['url'] : '';
      if (filterObj === 'database') {
        const title = extractRichTextPlain(item['title']) || 'Untitled Database';
        return { id, title, lastEdited, url, object: 'database' as const };
      }
      return {
        id,
        title: extractPageTitle(item),
        lastEdited,
        url,
        object: 'page' as const,
      };
    });

    res.json({ results });
  } catch (err) {
    console.error('Notion search error:', err);
    res.status(500).json({ error: 'Could not reach Notion API.' });
  }
});

// 6. Import a Notion page's blocks as safe HTML + plain text
app.post('/api/notion/page-content', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[NOTION_SESSION_COOKIE_NAME] as string | undefined;
  const session = getNotionSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Notion is not connected.' });
    return;
  }

  const pageId = typeof req.body?.pageId === 'string' ? req.body.pageId.trim() : '';
  if (!pageId || !UUID_OR_ID_PATTERN.test(pageId)) {
    res.status(400).json({ error: 'Invalid Notion page ID.' });
    return;
  }

  try {
    const [pageResp, blocksResp] = await Promise.all([
      fetch(`${NOTION_API_BASE}/pages/${encodeURIComponent(pageId)}`, {
        headers: notionHeaders(session.accessToken),
      }),
      fetch(`${NOTION_API_BASE}/blocks/${encodeURIComponent(pageId)}/children?page_size=100`, {
        headers: notionHeaders(session.accessToken),
      }),
    ]);

    if (!pageResp.ok || !blocksResp.ok) {
      res.status(pageResp.status === 401 ? 401 : 400).json({ error: 'Failed to load Notion page.' });
      return;
    }

    const pageData = (await pageResp.json()) as Record<string, unknown>;
    const blocksData = (await blocksResp.json()) as { results?: unknown[] };
    const converted = notionBlocksToSafeHtmlAndText(blocksData.results || []);

    res.json({
      id: pageId,
      title: extractPageTitle(pageData),
      lastEditedTime:
        typeof pageData['last_edited_time'] === 'string' ? pageData['last_edited_time'] : new Date().toISOString(),
      html: converted.html,
      plainText: converted.plainText,
    });
  } catch (err) {
    console.error('Notion page load error:', err);
    res.status(500).json({ error: 'Could not read Notion page content.' });
  }
});

// 7. Export a LifeDesk note to a selected Notion parent page
app.post('/api/notion/export-note', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[NOTION_SESSION_COOKIE_NAME] as string | undefined;
  const session = getNotionSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Notion is not connected.' });
    return;
  }

  const parentPageId = typeof req.body?.parentPageId === 'string' ? req.body.parentPageId.trim() : '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : 'LifeDesk Note';
  const plainText = typeof req.body?.plainText === 'string' ? req.body.plainText.slice(0, 50000) : '';

  if (!parentPageId || !UUID_OR_ID_PATTERN.test(parentPageId)) {
    res.status(400).json({ error: 'Select a valid Notion parent page.' });
    return;
  }

  const chunks = (plainText || '')
    .split(/\n+/)
    .map((line: string) => line.trim())
    .filter(Boolean)
    .slice(0, 80)
    .map((line: string) => ({
      object: 'block',
      type: 'paragraph',
      paragraph: {
        rich_text: [{ type: 'text', text: { content: line.slice(0, 1900) } }],
      },
    }));

  try {
    const createResp = await fetch(`${NOTION_API_BASE}/pages`, {
      method: 'POST',
      headers: notionHeaders(session.accessToken),
      body: JSON.stringify({
        parent: { type: 'page_id', page_id: parentPageId },
        properties: {
          title: [{ type: 'text', text: { content: title || 'LifeDesk Note' } }],
        },
        children: chunks,
      }),
    });

    if (!createResp.ok) {
      res.status(createResp.status === 401 ? 401 : 400).json({
        error: 'Could not create Notion page. Verify your Notion integration has access to the parent page.',
      });
      return;
    }

    const created = (await createResp.json()) as { id?: string; url?: string; last_edited_time?: string };
    res.json({
      id: created.id || '',
      url: created.url || '',
      lastEditedTime: created.last_edited_time || new Date().toISOString(),
    });
  } catch (err) {
    console.error('Notion export error:', err);
    res.status(500).json({ error: 'Could not export note to Notion.' });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    // Load Vite only for development. The packaged production server must not
    // resolve Vite because it is intentionally excluded from the server bundle.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Prevent Vite 8's @vite/client from opening a dead HMR WebSocket when HMR is disabled
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in middleware mode */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.type('application/javascript').send(patched);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = process.env['LIFEDESK_DIST_DIR']
      ? path.resolve(process.env['LIFEDESK_DIST_DIR'])
      : path.resolve('dist');
    app.use(express.static(distPath, { maxAge: '1d' }));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`LifeDesk server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
