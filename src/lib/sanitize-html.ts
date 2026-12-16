import DOMPurify from 'dompurify';

// Product descriptions are written by staff in PocketBase and shown as HTML. Only
// formatting survives: no scripts, event handlers, styles, forms or frames, so a
// compromised or careless admin account can't run code in customers' browsers.
const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'span', 'div',
  'strong', 'b', 'em', 'i', 'u', 's', 'small', 'sub', 'sup', 'mark',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
  'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'a', 'img',
];
const ALLOWED_ATTR = ['href', 'title', 'target', 'src', 'alt', 'width', 'height', 'colspan', 'rowspan'];

let hooksAdded = false;

function addHooks() {
  if (hooksAdded) return;
  hooksAdded = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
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
