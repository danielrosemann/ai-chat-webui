export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function truncate(text, maxLength) {
  const clean = String(text ?? '').trim().replace(/\s+/g, ' ');
  return clean.length > maxLength ? `${clean.slice(0, maxLength - 1).trim()}…` : clean;
}

export function formatDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString();
}

export function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString();
}

export function isToday(dateIso) {
  if (!dateIso) return false;
  const d = new Date(dateIso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear()
    && d.getMonth() === now.getMonth()
    && d.getDate() === now.getDate();
}

export function toast(message) {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    document.body.appendChild(root);
  }
  const item = document.createElement('div');
  item.className = 'toast';
  item.textContent = message;
  root.appendChild(item);
  setTimeout(() => item.remove(), 4000);
}

// Render model/user text as a small, safe subset of Markdown. Everything is
// HTML-escaped first; only the tags generated here (h3/strong/ol/li and the
// code-block chrome) reach the DOM. Header/bold/list transforms therefore
// run on already-escaped text, never on raw input.
export function formatContent(content) {
  if (typeof content !== 'string') return '';

  // Triple-quote blocks are treated as plain code blocks.
  const normalized = content.replace(/"""\s*([\s\S]*?)"""/g, (match, code) => {
    return '```\n' + code.trim() + '\n```';
  });

  const parts = normalized.split(/```(\w+)?\n([\s\S]*?)```/g);
  let formatted = '';

  for (let i = 0; i < parts.length; i++) {
    if (i % 3 === 0) {
      formatted += escapeHtml(parts[i])
        .replace(/^### (.*)$/gm, '<h3 class="content-header">$1</h3>')
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/^\d+\.\s+(.*)$/gm, '<li>$1</li>')
        .replace(/(<li>.*<\/li>\n?)+/g, '<ol>$&</ol>');
    } else if (i % 3 === 1) {
      const language = (parts[i] || 'text').replace(/[^a-zA-Z0-9_-]/g, '') || 'text';
      const code = escapeHtml(parts[i + 1] ?? '');
      const id = 'code-' + Math.random().toString(36).slice(2, 11);
      formatted += `
                <div class="code-block">
                    <div class="code-header">
                        <span>${language}</span>
                        <button class="copy-button" data-code-id="${id}">
                            <svg viewBox="0 0 24 24" class="copy-icon">
                                <path d="M16 1H4C2.9 1 2 1.9 2 3V17H4V3H16V1ZM19 5H8C6.9 5 6 5.9 6 7V21C6 22.1 6.9 23 8 23H19C20.1 23 21 22.1 21 21V7C21 5.9 20.1 5 19 5ZM8 21H19V7H8V21Z"/>
                            </svg>
                            Copy
                        </button>
                    </div>
                    <pre><code id="${id}" class="language-${language}">${code.trim()}</code></pre>
                </div>`;
      i++; // code body already consumed
    }
  }
  return formatted;
}
