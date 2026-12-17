// Shared helpers for the hotmix_*.pb.js hooks.
//
// PocketBase runs every hook handler in its own isolated JS context, so handlers can't see
// variables declared at the top of a .pb.js file. Each handler loads this module with
// require(`${__hooks}/hotmix_lib.js`) instead.

// ---- Names in your PocketBase -------------------------------------------------------
// Change these if your collections are named differently.
const ORDERS = "orders";
const PAYMENTS = "payments";
const PRODUCTS = "products";
const USERS = "users";

// ---- Shipping (#24) ------------------------------------------------------------------
// Keep in step with src/lib/shipping.ts in the storefront.
const CASABLANCA_SHIPPING_PRICE = 20;
const OTHER_CITIES_SHIPPING_PRICE = 30;

// ---- Order items (#24) ---------------------------------------------------------------
const MAX_ITEM_QUANTITY = 20;

// ---- Login codes (#14) ---------------------------------------------------------------
const OTP_EMAIL_MIN_GAP_SECONDS = 50; // the storefront offers "resend" after 60 s
const OTP_EMAIL_MAX_PER_HOUR = 6;
// Per network address. Kept generous because many Moroccan mobile customers share one
// address behind their carrier.
const OTP_IP_MAX_PER_10_MIN = 30;
const OTP_CHECKS_IP_MAX_PER_10_MIN = 60;
const SIGNUPS_IP_MAX_PER_10_MIN = 10;
const OTP_MAX_WRONG_CODES = 5;
// Create the account on the server when a code is asked for an unknown email, so the
// users collection's create rule can be set to superusers only.
const CREATE_ACCOUNT_ON_OTP_REQUEST = true;

// --------------------------------------------------------------------------------------

function fieldOf(record, name) {
  try {
    return record.collection().fields.getByName(name) || null;
  } catch {
    return null;
  }
}

function hasField(record, name) {
  return fieldOf(record, name) !== null;
}

// ---- Saves made by the shop --------------------------------------------------------------
// The order rules below are for the website. Saves made through PocketBase's records API
// (the dashboard, /api/collections/... and /api/batch) by a superuser, or by the user accounts
// listed in HOTMIX_STAFF_USER_IDS (comma-separated ids), are left alone. Saves made by custom
// routes, cron jobs or other hooks follow the rules unless that code calls markStaffSave().
// The request hooks in hotmix_orders_guard.pb.js mark such records before they are saved,
// with a value only this server knows, so a shopper can't send the mark themselves.

const STAFF_MARK = "__hotmix_staff_save";

function staffToken() {
  return $app.store().getOrSet("hotmix_staff_token", () => $security.randomString(40));
}

function isStaffRequest(e) {
  try {
    if (e.hasSuperuserAuth()) return true;
  } catch {}
  const ids = String($os.getenv("HOTMIX_STAFF_USER_IDS") || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s);
  return !!(e.auth && ids.indexOf(e.auth.id) >= 0);
}

function markRequestSave(e) {
  if (!e.record) return;
  e.record.set(STAFF_MARK, isStaffRequest(e) ? staffToken() : "");
}

// For the shop's own server code (a custom route or a cron job): call this on a record before
// $app.save(record) to save it as the shop, past the order rules
function markStaffSave(record) {
  record.set(STAFF_MARK, staffToken());
}

function isStaffSave(record) {
  try {
    const mark = record.get(STAFF_MARK);
    return !!mark && String(mark) === staffToken();
  } catch {
    return false;
  }
}

function shippingPriceFor(city) {
  const c = String(city || "").trim().toLowerCase();
  return c === "casablanca" ? CASABLANCA_SHIPPING_PRICE : OTHER_CITIES_SHIPPING_PRICE;
}

// Sets the order's shipping price from its city, whatever the browser sent.
function enforceShipping(order) {
  if (!hasField(order, "shipping_price") || !hasField(order, "city")) return;
  const price = shippingPriceFor(order.getString("city"));
  if (!order.isNew() && order.getFloat("shipping_price") !== price) {
    $app.logger().warn("hotmix: corrected an order's shipping price", "order", order.id, "sent", order.getFloat("shipping_price"), "saved", price);
  }
  order.set("shipping_price", price);
}

// A new order or payment always starts unpaid; only the shop marks it paid later.
function forcePendingPayment(record, statusField) {
  const field = fieldOf(record, statusField);
  if (!field) return;
  const type = field.type();
  if (type === "json") {
    let payment = {};
    try {
      const raw = record.getString(statusField);
      const parsed = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) payment = parsed;
    } catch {
      payment = {};
    }
    payment.status = "pending";
    record.set(statusField, payment);
    return;
  }
  if (type === "select") {
    // Only when "pending" is one of the field's options, so the save never fails
    const values = field.values || [];
    for (let i = 0; i < values.length; i++) {
      if (values[i] === "pending") {
        record.set(statusField, "pending");
        return;
      }
    }
    return;
  }
  if (type === "text") record.set(statusField, "pending");
}

// The website can't change whether an order or payment is paid: on an update that isn't the
// shop's, the status goes back to what it was
function keepPaymentStatus(record, statusField) {
  const field = fieldOf(record, statusField);
  if (!field) return;
  const before = record.original();
  if (field.type() === "json") {
    const parse = (raw) => {
      try {
        const v = raw ? JSON.parse(raw) : {};
        return v && typeof v === "object" && !Array.isArray(v) ? v : {};
      } catch {
        return {};
      }
    };
    const old = parse(before.getString(statusField));
    const now = parse(record.getString(statusField));
    // No status saved before (e.g. the route saves a new order twice): it starts as pending
    if (old.status === undefined || old.status === null || old.status === "") {
      forcePendingPayment(record, statusField);
      return;
    }
    if (old.status === now.status) return;
    $app.logger().warn("hotmix: kept a payment status the website tried to change", "record", record.id, "kept", String(old.status), "sent", String(now.status));
    now.status = old.status;
    record.set(statusField, now);
    return;
  }
  if (field.type() === "select" || field.type() === "text") {
    if (before.getString(statusField) === "") forcePendingPayment(record, statusField);
    else if (before.getString(statusField) !== record.getString(statusField)) {
      $app.logger().warn("hotmix: kept a payment status the website tried to change", "record", record.id, "kept", before.getString(statusField), "sent", record.getString(statusField));
      record.set(statusField, before.get(statusField));
    }
  }
}

// An order item is any record with a "product" relation to the products collection and a
// numeric "quantity". Found by shape so the collection's own name doesn't matter.
function isOrderItem(record) {
  const product = fieldOf(record, "product");
  const quantity = fieldOf(record, "quantity");
  if (!product || !quantity) return false;
  if (product.type() !== "relation" || quantity.type() !== "number") return false;
  try {
    const products = $app.findCollectionByNameOrId(PRODUCTS);
    return product.collectionId === products.id;
  } catch {
    return false;
  }
}

// The storefront recognises these by data.hotmix_order_item.code ("item_invalid" or
// "item_unavailable") and shows its own translated message
// The code is also put at the start of the message, because the shop's order route answers with
// only the message ({error, details}), and the checkout reads the code from there.
function badItem(message, code) {
  const itemCode = code || "item_invalid";
  return new BadRequestError(`[${itemCode}] ${message}`, {
    hotmix_order_item: new ValidationError(itemCode, message),
  });
}

// Ids and names (lowercase) of the records a product links to in one of its relation fields
function optionValues(product, fieldName) {
  const field = fieldOf(product, fieldName);
  if (!field || field.type() !== "relation") return null;
  const ids = product.getStringSlice(fieldName);
  const allowed = {};
  ids.forEach((id) => (allowed[id] = true));
  if (ids.length > 0) {
    try {
      const related = $app.findRecordsByIds(field.collectionId, ids);
      related.forEach((r) => {
        const name = r.getString("name");
        if (name) allowed[name.toLowerCase()] = true;
      });
    } catch {}
  }
  return { count: ids.length, allowed };
}

// The item's size or colour must be one the product offers, and must be given when it
// offers any. Item fields may hold the option's id (relation) or its name (text).
function checkOption(item, product, itemField, productField, label) {
  if (!hasField(item, itemField)) return;
  const options = optionValues(product, productField);
  if (!options) return;
  const value = item.getString(itemField).trim();
  if (!value) {
    if (options.count > 0) throw badItem(`Choose a ${label} for ${product.getString("name") || "this product"}.`);
    return;
  }
  if (!options.allowed[value] && !options.allowed[value.toLowerCase()]) {
    throw badItem(`This ${label} isn't available for ${product.getString("name") || "this product"}.`);
  }
}

function validateQuantity(item) {
  const quantity = item.getFloat("quantity");
  if (!(quantity >= 1 && quantity <= MAX_ITEM_QUANTITY && Math.floor(quantity) === quantity)) {
    throw badItem(`Quantity must be a whole number from 1 to ${MAX_ITEM_QUANTITY}.`);
  }
}

function validateOrderItem(item, isNew) {
  validateQuantity(item);
  const productId = item.getString("product");
  let product;
  try {
    product = $app.findRecordById(PRODUCTS, productId);
  } catch {
    throw badItem("This product doesn't exist.", "item_unavailable");
  }
  // Only new items: an order placed before a product was archived stays editable by the shop
  if (isNew && hasField(product, "status") && product.getString("status") !== "published") {
    throw badItem(`${product.getString("name") || "This product"} is no longer available.`, "item_unavailable");
  }
  checkOption(item, product, "size", "sizes", "size");
  checkOption(item, product, "color", "colors", "colour");
}

// ---- Rate limiting ---------------------------------------------------------------------
// Counters live in PocketBase's in-memory store, so they reset when the server restarts.

const STORE_PREFIX = "hotmix_rl:";

// The visitor's address. When PocketBase sits behind Cloudflare or another proxy, set
// Settings > Application > "User IP proxy headers" so realIP() is the visitor, not the proxy.
function clientIp(e) {
  try {
    return e.realIP() || "";
  } catch {
    return "";
  }
}

function isPrivateIp(ip) {
  return (
    !ip ||
    ip === "::1" ||
    ip.indexOf("127.") === 0 ||
    ip.indexOf("10.") === 0 ||
    ip.indexOf("192.168.") === 0 ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    ip.indexOf("fc") === 0 ||
    ip.indexOf("fd") === 0
  );
}

// The key a network address is counted under. IPv6 customers get a whole /64 block from
// their provider, so the block is counted, not each address in it.
function ipKey(ip) {
  ip = String(ip || "");
  if (ip.indexOf(":") < 0) return ip;
  // An IPv4 address written the IPv6 way (::ffff:1.2.3.4) is counted as the IPv4 address
  if (ip.indexOf(".") >= 0) return ip.slice(ip.lastIndexOf(":") + 1);
  let parts = ip.split("::");
  const head = parts[0] ? parts[0].split(":") : [];
  const tail = parts.length > 1 && parts[1] ? parts[1].split(":") : [];
  const groups = head.concat(new Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), tail);
  return groups
    .slice(0, 4)
    .map((g) => (parseInt(g || "0", 16) || 0).toString(16))
    .join(":") + "::/64";
}

// Times (ms) of recent hits for a key, newest last, keeping only the last `windowMs`
function recentHits(key, windowMs, now) {
  const store = $app.store();
  return keepRecent(store.has(STORE_PREFIX + key) ? store.get(STORE_PREFIX + key) : [], windowMs, now);
}

function saveHits(key, hits) {
  const store = $app.store();
  if (hits.length === 0) store.remove(STORE_PREFIX + key);
  else store.set(STORE_PREFIX + key, hits);
}

function tooMany(message) {
  return new TooManyRequestsError(message || "Too many attempts. Please try again in a few minutes.");
}

function keepRecent(raw, windowMs, now) {
  const hits = [];
  for (let i = 0; i < (raw ? raw.length : 0); i++) {
    const t = Number(raw[i]);
    if (now - t < windowMs) hits.push(t);
  }
  return hits;
}

// Records a hit for `key` unless it already has `max` in the window. Done in one step under
// the store's lock, so requests sent at the same moment can't all slip under the limit.
// Returns false (and records nothing) when over the limit, or when `minGapMs` is given and
// the last hit was more recent than that.
function tryHit(key, max, windowMs, now, minGapMs) {
  now = now || Date.now();
  let allowed = false;
  $app.store().setFunc(STORE_PREFIX + key, (old) => {
    const hits = keepRecent(old, windowMs, now);
    const last = hits.length ? hits[hits.length - 1] : 0;
    if (hits.length < max && !(minGapMs && now - last < minGapMs)) {
      hits.push(now);
      allowed = true;
    }
    return hits;
  });
  return allowed;
}

// Throws 429 when `key` already has `max` hits in the window; otherwise records this one.
function hit(key, max, windowMs) {
  if (!tryHit(key, max, windowMs)) throw tooMany();
}

// Takes back the newest hit recorded for `key` (used when an attempt turns out fine)
function undoHit(key, at) {
  // An emptied list stays until pruneCounters drops it, so a hit recorded meanwhile isn't lost
  $app.store().setFunc(STORE_PREFIX + key, (old) => {
    const hits = keepRecent(old, 24 * 60 * 60 * 1000, Date.now());
    const i = hits.lastIndexOf(at);
    if (i >= 0) hits.splice(i, 1);
    return hits;
  });
}

// Drops counters with nothing left in the last hour, so the store doesn't grow forever
function pruneCounters() {
  const store = $app.store();
  const now = Date.now();
  const all = store.getAll();
  for (const key in all) {
    if (String(key).indexOf(STORE_PREFIX) !== 0) continue;
    const raw = all[key];
    let keep = false;
    // Wrong-code counters last a day; everything else an hour
    const maxAge = String(key).indexOf(STORE_PREFIX + "otp_fail:") === 0 ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000;
    for (let j = 0; j < (raw ? raw.length : 0); j++) {
      if (now - Number(raw[j]) < maxAge) keep = true;
    }
    if (!keep) store.remove(key);
  }
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

// The inbox an address really reaches, for counting only: "+tags" are dropped, and for Gmail
// the dots too ("Sara.A+shop@gmail.com" and "saraa@googlemail.com" are one inbox). Accounts
// keep the address as typed.
function mailboxKey(email) {
  const at = email.lastIndexOf("@");
  if (at < 0) return email;
  let local = email.slice(0, at);
  let domain = email.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return local + "@" + domain;
}

function looksLikeEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// A username from the email's first part, like the storefront's src/lib/otp-signup.ts but
// with only letters, digits and "_" so it passes any username pattern
function baseUsername(email) {
  let local = String(email).split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z0-9]+/, "");
  local = local.slice(0, 30);
  if (local.length < 3) local = ("user_" + local).slice(0, 30);
  return local;
}

function randomSuffix() {
  return $security.randomStringWithAlphabet(6, "abcdefghijklmnopqrstuvwxyz0123456789");
}

// Any account with this email, whatever its capitals
function findUserByEmail(email) {
  try {
    return $app.findFirstRecordByFilter(USERS, "email:lower = {:email}", { email: String(email).toLowerCase() });
  } catch {
    return null;
  }
}

// Creates a customer account for `email` if there is none in any capitals, like the
// storefront used to. The email is kept as typed, as the storefront does.
function ensureCustomerAccount(email) {
  email = String(email || "").trim();
  if (!CREATE_ACCOUNT_ON_OTP_REQUEST) return;
  if (!looksLikeEmail(email)) return; // PocketBase answers the bad email itself
  if (findUserByEmail(email)) return;
  const collection = $app.findCollectionByNameOrId(USERS);
  const base = baseUsername(email);
  const candidates = [base, (base.slice(0, 23) + "_" + randomSuffix()), (base.slice(0, 23) + "_" + randomSuffix())];
  let lastError = null;
  for (let i = 0; i < candidates.length; i++) {
    const user = new Record(collection);
    user.setEmail(email);
    // Customers sign in by emailed code only, so nobody ever uses this password
    user.setPassword($security.randomString(40));
    if (hasField(user, "emailVisibility")) user.set("emailVisibility", true);
    if (hasField(user, "username")) user.set("username", candidates[i]);
    try {
      $app.save(user);
      return;
    } catch (err) {
      lastError = err;
      // Someone created it at the same moment: fine
      if (findUserByEmail(email)) return;
      if (!hasField(user, "username")) break;
    }
  }
  // Let PocketBase answer as it would have; the code just won't arrive. Logged for the shop.
  $app.logger().warn("hotmix: could not create account for OTP sign-in", "error", String(lastError));
}

module.exports = {
  ORDERS,
  PAYMENTS,
  PRODUCTS,
  USERS,
  OTP_EMAIL_MIN_GAP_SECONDS,
  OTP_EMAIL_MAX_PER_HOUR,
  OTP_IP_MAX_PER_10_MIN,
  OTP_CHECKS_IP_MAX_PER_10_MIN,
  SIGNUPS_IP_MAX_PER_10_MIN,
  OTP_MAX_WRONG_CODES,
  shippingPriceFor,
  enforceShipping,
  forcePendingPayment,
  keepPaymentStatus,
  markRequestSave,
  markStaffSave,
  isStaffSave,
  isStaffRequest,
  isOrderItem,
  validateQuantity,
  validateOrderItem,
  clientIp,
  ipKey,
  isPrivateIp,
  recentHits,
  saveHits,
  tryHit,
  undoHit,
  hit,
  tooMany,
  pruneCounters,
  normalizeEmail,
  looksLikeEmail,
  mailboxKey,
  baseUsername,
  ensureCustomerAccount,
  fieldOf,
  hasField,
};
