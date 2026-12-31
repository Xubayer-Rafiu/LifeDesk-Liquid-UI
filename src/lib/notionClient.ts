export interface NotionStatus {
  configured: boolean;
  connected: boolean;
  workspaceName: string | null;
  redirectUri: string;
}

export interface NotionSearchResult {
  id: string;
  title: string;
  lastEdited: string;
  url: string;
  object: 'page' | 'database';
}

export interface NotionPageContent {
  id: string;
  title: string;
  lastEditedTime: string;
  html: string;
  plainText: string;
}

export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export async function getNotionStatus(): Promise<NotionStatus> {
  const resp = await fetch('/api/auth/notion/status', { credentials: 'include' });
  if (!resp.ok) {
    return {
      configured: false,
      connected: false,
      workspaceName: null,
      redirectUri: `${window.location.origin}/auth/callback`,
    };
  }
  return (await resp.json()) as NotionStatus;
}

export async function getNotionAuthUrl(): Promise<string> {
  const resp = await fetch('/api/auth/notion/url', { credentials: 'include' });
  const data = (await resp.json()) as { url?: string; error?: string };
  if (!resp.ok || !data.url) {
    throw new Error(data.error || 'Could not start Notion connection.');
  }
  return data.url;
}

export async function logoutNotion(): Promise<void> {
  await fetch('/api/auth/notion/logout', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function searchNotion(
  query: string,
  objectType: 'page' | 'database' = 'page'
): Promise<NotionSearchResult[]> {
  const resp = await fetch('/api/notion/search', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, objectType }),
  });
  const data = (await resp.json()) as { results?: NotionSearchResult[]; error?: string };
  if (!resp.ok) {
    throw new Error(data.error || 'Notion search failed.');
  }
  return data.results || [];
}

export async function fetchNotionPageContent(pageId: string): Promise<NotionPageContent> {
  const resp = await fetch('/api/notion/page-content', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pageId }),
  });
  const data = (await resp.json()) as NotionPageContent & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || 'Failed to read Notion page.');
  }
  return data;
}

export async function exportNoteToNotion(
  parentPageId: string,
  title: string,
  plainText: string
): Promise<{ id: string; url: string; lastEditedTime: string }> {
  const resp = await fetch('/api/notion/export-note', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parentPageId, title, plainText }),
  });
  const data = (await resp.json()) as {
    id?: string;
    url?: string;
    lastEditedTime?: string;
    error?: string;
  };
  if (!resp.ok || !data.id) {
    throw new Error(data.error || 'Failed to export note to Notion.');
  }
  return {
    id: data.id,
    url: data.url || '',
    lastEditedTime: data.lastEditedTime || new Date().toISOString(),
  };
}
