// Utility helpers for Meta (Facebook) Pixel events
// Usage: import { trackPurchase, trackAddToCart, ... } from '@/lib/pixel';

/* eslint-disable @typescript-eslint/no-explicit-any */

const CURRENCY = 'MAD';

// Every event carries an event id. Meta uses it to drop the duplicate when the same
// event also arrives from the server (Conversions API), so Purchase uses the order id.
export function newEventId(prefix = 'ev'): string {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

function safeNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

type PendingEvent = { event: string; params: Record<string, unknown>; eventId?: string };

// The Pixel script loads after the page becomes interactive, so an event fired on the
// first render (ViewContent on a product page opened from an ad) can come before fbq
// exists. Those wait here for up to 10 seconds instead of being lost.
const pending: PendingEvent[] = [];
let waitTimer: ReturnType<typeof setInterval> | null = null;
const WAIT_STEP_MS = 250;
const WAIT_MAX_STEPS = 40;

function send(fbq: (...args: unknown[]) => void, { event, params, eventId }: PendingEvent) {
  if (eventId) fbq('track', event, params, { eventID: eventId });
  else fbq('track', event, params);
}

function waitForPixel() {
  if (waitTimer) return;
  let steps = 0;
  waitTimer = setInterval(() => {
    steps += 1;
    const fbq = (window as any).fbq;
    if (typeof fbq === 'function') {
      pending.splice(0).forEach((item) => send(fbq, item));
    }
    if (typeof fbq === 'function' || steps >= WAIT_MAX_STEPS) {
      if (waitTimer) clearInterval(waitTimer);
      waitTimer = null;
      pending.length = 0;
    }
  }, WAIT_STEP_MS);
}

/** Fire any standard or custom Pixel event */
export function trackEvent(event: string, params?: Record<string, unknown>, eventId?: string) {
  if (typeof window === 'undefined') return;

  const item = { event, params: params ?? {}, eventId };
  const fbq = (window as any).fbq;
  if (typeof fbq === 'function') {
    send(fbq, item);
    return;
  }
  pending.push(item);
  waitForPixel();
}

type PixelProduct = { id: string | number; name?: string; price?: number; sale_price?: number };

const unitPrice = (product: PixelProduct) => safeNumber(product.sale_price || product.price);

/** Product page opened */
export function trackViewContent(product: PixelProduct) {
  trackEvent('ViewContent', {
    content_ids: [String(product.id)],
    content_name: product.name,
    content_type: 'product',
    value: unitPrice(product),
    currency: CURRENCY,
  }, newEventId('view'));
}

/** Item put in the cart */
export function trackAddToCart(product: PixelProduct, quantity: number, price: number) {
  const qty = Math.max(1, safeNumber(quantity));
  trackEvent('AddToCart', {
    content_ids: [String(product.id)],
    content_name: product.name,
    content_type: 'product',
    contents: [{ id: String(product.id), quantity: qty }],
    value: safeNumber(price) * qty,
    currency: CURRENCY,
  }, newEventId('cart'));
}

/** Product saved to the wishlist (only its id is known there) */
export function trackAddToWishlist(productId: string) {
  trackEvent('AddToWishlist', {
    content_ids: [String(productId)],
    content_type: 'product',
  }, newEventId('wish'));
}

/** Checkout page opened with items in it */
export function trackInitiateCheckout(
  items: { id: string; quantity: number }[],
  value: number,
) {
  trackEvent('InitiateCheckout', {
    content_ids: items.map(item => String(item.id)),
    contents: items.map(item => ({ id: String(item.id), quantity: Math.max(1, safeNumber(item.quantity)) })),
    content_type: 'product',
    num_items: items.reduce((sum, item) => sum + Math.max(1, safeNumber(item.quantity)), 0),
    value: safeNumber(value),
    currency: CURRENCY,
  }, newEventId('checkout'));
}

/** A search was submitted */
export function trackSearch(query: string) {
  const searchString = query.trim();
  if (!searchString) return;
  trackEvent('Search', { search_string: searchString }, newEventId('search'));
}

/** Fire the standard "Purchase" event.
 *  @param value      - total order value (number)
 *  @param currency   - ISO 4217 currency code, default "MAD"
 *  @param contentIds - array of product IDs in the order
 *  @param eventId    - deduplication id: the saved order's id, so a server-side
 *                      (Conversions API) Purchase for the same order counts once
 */
export function trackPurchase(
  value: number,
  currency = CURRENCY,
  contentIds: string[] = [],
  eventId?: string,
) {
  const safeCurrency = (currency || CURRENCY).toString().toUpperCase().trim();

  trackEvent('Purchase', {
    value: safeNumber(value),
    currency: safeCurrency,
    content_ids: Array.isArray(contentIds) ? contentIds : [],
    content_type: 'product',
  }, eventId || newEventId('purchase'));
}
