import DOMPurify from 'dompurify';

// Product descriptions are written by staff in PocketBase and shown as HTML. Only
// formatting survives: no scripts, event handlers, forms or frames, so a compromised
// or careless admin account can't run code in customers' browsers. Text direction and
// simple inline styling from a rich-text editor (alignment, weight, italics) are kept.
const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'span', 'div',
  'strong', 'b', 'em', 'i', 'u', 's', 'small', 'sub', 'sup', 'mark',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
  'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'a', 'img',
  'section', 'figure', 'figcaption', 'pre', 'code',
];
const ALLOWED_ATTR = [
  'href', 'title', 'target', 'src', 'alt', 'width', 'height', 'colspan', 'rowspan',
  'dir', 'style',
];

// Inline styles are cut down to these properties, so a description can't cover the
// page (position, z-index), load anything (url()) or break the layout. Colours and
// sizes are left out too: text pasted from Docs or Word carries black text and white
// backgrounds that would be unreadable on the store's dark theme.
const ALLOWED_STYLES = new Set([
  'text-align', 'direction', 'font-weight', 'font-style', 'text-decoration',
]);

export function cleanStyle(style: string): string {
  return style
    .split(';')
    .map((rule) => {
      const at = rule.indexOf(':');
      if (at < 0) return '';
      const name = rule.slice(0, at).trim().toLowerCase();
      const value = rule.slice(at + 1).trim();
      if (!ALLOWED_STYLES.has(name) || !value) return '';
      if (/url\s*\(|expression\s*\(|[\\<>]/i.test(value)) return '';
      return `${name}: ${value}`;
    })
    .filter(Boolean)
    .join('; ');
}

let hooksAdded = false;

function addHooks() {
  if (hooksAdded) return;
  hooksAdded = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    const style = node.getAttribute('style');
    if (style !== null) {
      const cleaned = cleanStyle(style);
      if (cleaned) node.setAttribute('style', cleaned);
      else node.removeAttribute('style');
    }
    if (node.tagName === 'A') {
      // Links that open a new tab can't reach back into the store's window
      if (node.getAttribute('target') === '_blank') {
        node.setAttribute('rel', 'noopener noreferrer');
      } else {
        node.removeAttribute('target');
      }
    }
  });
}

export function sanitizeHtml(html: string | null | undefined): string {
  if (!html) return '';
  // DOMPurify needs a DOM. These descriptions only render in the browser; on the server
  // nothing is output rather than unsanitised HTML.
  if (typeof window === 'undefined' || !DOMPurify.isSupported) return '';
  addHooks();
  return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR, ALLOW_DATA_ATTR: false });
}
