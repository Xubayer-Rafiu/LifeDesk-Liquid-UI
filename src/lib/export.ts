import { NoteItem } from '../types';

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function sanitizeFilename(name: string): string {
  return (name.trim() || 'untitled').replace(/[\\/:*?"<>|]/g, '-').slice(0, 80);
}

export function stripHtmlToPlainText(html: string): string {
  if (!html) return '';
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
}

export function htmlToMarkdown(html: string): string {
  const container = document.createElement('div');
  container.innerHTML = html;

  function convertNode(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const children = () => Array.from(el.childNodes).map(convertNode).join('');

    switch (tag) {
      case 'h1':
        return `# ${children().trim()}\n\n`;
      case 'h2':
        return `## ${children().trim()}\n\n`;
      case 'h3':
        return `### ${children().trim()}\n\n`;
      case 'p':
      case 'div': {
        const inner = children().trim();
        return inner ? `${inner}\n\n` : '\n';
      }
      case 'br':
        return '\n';
      case 'strong':
      case 'b':
        return `**${children()}**`;
      case 'em':
      case 'i':
        return `*${children()}*`;
      case 'u':
        return `<u>${children()}</u>`;
      case 's':
      case 'strike':
      case 'del':
        return `~~${children()}~~`;
      case 'code':
        if (el.parentElement?.tagName.toLowerCase() === 'pre') {
          return children();
        }
        return `\`${children()}\``;
      case 'pre':
        return `\`\`\`\n${el.textContent || ''}\n\`\`\`\n\n`;
      case 'blockquote':
        return (
          children()
            .trim()
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n') + '\n\n'
        );
      case 'ul':
        return (
          Array.from(el.children)
            .map((li) => `- ${convertNode(li).trim()}`)
            .join('\n') + '\n\n'
        );
      case 'ol':
        return (
          Array.from(el.children)
            .map((li, i) => `${i + 1}. ${convertNode(li).trim()}`)
            .join('\n') + '\n\n'
        );
      case 'li':
        return children();
      case 'a': {
        const href = el.getAttribute('href') || '';
        return href ? `[${children()}](${href})` : children();
      }
      case 'input': {
        if ((el as HTMLInputElement).type === 'checkbox') {
          return (el as HTMLInputElement).checked ? '[x] ' : '[ ] ';
        }
        return '';
      }
      default:
        return children();
    }
  }

  return convertNode(container).replace(/\n{3,}/g, '\n\n').trim();
}

export function exportNoteAsTxt(note: NoteItem): void {
  const title = note.title.trim() || 'Untitled Note';
  const body = htmlToMarkdown(note.content)
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1');
  const meta = [
    `Title: ${title}`,
    note.tags.length ? `Tags: ${note.tags.join(', ')}` : '',
    `Created: ${new Date(note.createdAt).toLocaleString()}`,
    `Modified: ${new Date(note.updatedAt).toLocaleString()}`,
    '',
    '---',
    '',
    body,
  ]
    .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
    .join('\n');

  downloadTextFile(`${sanitizeFilename(title)}.txt`, meta, 'text/plain;charset=utf-8');
}

export function exportNoteAsMarkdown(note: NoteItem): void {
  const title = note.title.trim() || 'Untitled Note';
  const body = htmlToMarkdown(note.content);
  const frontmatter = [
    '---',
    `title: "${title.replace(/"/g, '\\"')}"`,
    note.tags.length ? `tags: [${note.tags.map((t) => `"${t}"`).join(', ')}]` : null,
    `created: ${note.createdAt}`,
    `updated: ${note.updatedAt}`,
    '---',
    '',
    `# ${title}`,
    '',
    body,
  ]
    .filter((v) => v !== null)
    .join('\n');

  downloadTextFile(`${sanitizeFilename(title)}.md`, frontmatter, 'text/markdown;charset=utf-8');
}

export function exportAllNotesBackup(notes: NoteItem[]): void {
  const payload = {
    app: 'LifeDesk',
    type: 'notes-backup',
    exportedAt: new Date().toISOString(),
    count: notes.length,
    notes,
  };
  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(
    `lifedesk-notes-${dateStamp}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}
