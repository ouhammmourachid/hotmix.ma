// Helpers for hotmix_meta_capi.pb.js (#62). Loaded with require() inside each handler.

const QUEUE_PREFIX = "hotmix_capi_order:";
// Meta takes Purchase events up to 7 days old. Retries back off from 1 minute to 1 hour and
// stop after a day, so an outage of up to about a day loses nothing (unless the server restarts).
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 30;
// An order with no website visitor attached by then was entered some other way
const VISITOR_WAIT_MS = 2 * 60 * 1000;

function env(name) {
  return String($os.getenv(name) || "").trim();
}

function enabled() {
  return !!(env("HOTMIX_META_PIXEL_ID") && env("HOTMIX_META_CAPI_TOKEN"));
}

function graphUrl() {
  // HOTMIX_META_GRAPH_URL is only for testing against a local stand-in
  const base = env("HOTMIX_META_GRAPH_URL") || "https://graph.facebook.com";
  const version = env("HOTMIX_META_GRAPH_VERSION") || "v26.0";
  return `${base}/${version}/${env("HOTMIX_META_PIXEL_ID")}/events`;
}

function sha256(value) {
  const v = String(value || "").trim().toLowerCase();
  return v ? $security.sha256(v) : "";
}

// Meta wants digits with the country code: 0612345678 -> 212612345678
function normalizePhone(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.indexOf("00") === 0) digits = digits.slice(2);
  if (digits.indexOf("0") === 0) digits = "212" + digits.slice(1);
  return digits;
}

// Queue entries are stored as JSON text, never as objects: PocketBase hands back the stored
// value itself, and changing a shared object from two requests at once can crash the server.
function readEntry(raw) {
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Changes one entry under the store's lock. `change` gets a fresh copy and returns the new
// entry, or null to leave it as it was.
function updateEntry(key, change) {
  let result = null;
  if (!$app.store().has(key)) return null;
  $app.store().setFunc(key, (old) => {
    const entry = readEntry(old);
    if (!entry) return old;
    const next = change(entry);
    if (!next) return old;
    result = next;
    return JSON.stringify(next);
  });
  return result;
}

// Every new order placed by anyone but the shop waits here briefly. Only the website's order
// route attaches the visitor (attachVisitor), and only orders with a visitor are sent: an
// order the shop types in from a phone call or a message isn't an ad conversion.
function queuePurchase(order) {
  $app.store().set(
    QUEUE_PREFIX + order.id,
    JSON.stringify({
      orderId: order.id,
      phone: normalizePhone(order.getString("phone_number")),
      queuedAt: Date.now(),
      attempts: 0,
      nextAt: 0,
      visitor: null,
    }),
  );
}

// Called once the website's order route has succeeded: the order it just saved is the newest
// one waiting with this phone number and no visitor yet
function attachVisitor(phone, visitor) {
  const key = normalizePhone(phone);
  if (!key) return;
  const all = $app.store().getAll();
  const now = Date.now();
  let newestKey = "";
  let newestAt = 0;
  for (const k in all) {
    if (String(k).indexOf(QUEUE_PREFIX) !== 0) continue;
    const entry = readEntry(all[k]);
    if (!entry || entry.visitor || entry.phone !== key || now - Number(entry.queuedAt) > VISITOR_WAIT_MS) continue;
    if (Number(entry.queuedAt) >= newestAt) {
      newestAt = Number(entry.queuedAt);
      newestKey = k;
    }
  }
  if (!newestKey) return;
  updateEntry(newestKey, (entry) => {
    if (entry.visitor) return null;
    entry.visitor = {
      ip: String(visitor.ip || ""),
      userAgent: String(visitor.userAgent || ""),
      userId: String(visitor.userId || ""),
    };
    return entry;
  });
}

// Meta: lowercase, no spaces or punctuation. Accents are dropped ("Fès" -> "fes").
function plainLetters(value) {
  let v = String(value || "").trim().toLowerCase();
  try {
    v = v.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  } catch {}
  // Spaces, digits and ASCII punctuation, plus the typographic apostrophe and middle dot
  return v.replace(/[\s0-9!-\/:-@\[-`{-~\u2019\u00b7]/g, "");
}

// Order items: records with a "product" relation and a "quantity", linked to this order
function orderItems(order) {
  const lib = require(`${__hooks}/hotmix_lib.js`);
  const items = [];
  let products;
  try {
    products = $app.findCollectionByNameOrId(lib.PRODUCTS);
  } catch {
    return items;
  }
  const collections = $app.findAllCollections("base");
  for (let i = 0; i < collections.length; i++) {
    const c = collections[i];
    const product = c.fields.getByName("product");
    const quantity = c.fields.getByName("quantity");
    if (!product || !quantity || product.type() !== "relation" || product.collectionId !== products.id) continue;
    let orderField = null;
    const fields = c.fields;
    for (let j = 0; j < fields.length; j++) {
      const f = fields[j];
      if (f.type() === "relation" && f.collectionId === order.collection().id) orderField = f.name;
    }
    if (!orderField) continue;
    try {
      const records = $app.findRecordsByFilter(c.id, `${orderField} = {:id}`, "", 200, 0, { id: order.id });
      records.forEach((r) => items.push(r));
    } catch {}
  }
  return items;
}

function buildEvent(order, entry) {
  const items = orderItems(order);
  const contents = items.map((it) => ({
    id: it.getString("product"),
    quantity: it.getInt("quantity") || 1,
  }));
  let value = order.getFloat("total_price");
  if (!(value > 0)) {
    value = 0;
    items.forEach((it) => (value += (it.getFloat("price") || 0) * (it.getInt("quantity") || 1)));
  }
  // Shipping, like the browser's Pixel value. The live shop's orders keep no shipping price, so
  // it comes from the city then (the same prices the checkout uses).
  const lib = require(`${__hooks}/hotmix_lib.js`);
  value += lib.fieldOf(order, "shipping_price")
    ? order.getFloat("shipping_price") || 0
    : lib.shippingPriceFor(order.getString("city"));

  const visitor = entry.visitor || {};
  const userData = { country: [sha256("ma")] };
  const phone = normalizePhone(order.getString("phone_number"));
  if (phone) userData.ph = [sha256(phone)];
  const city = plainLetters(order.getString("city")).replace(/[^a-z]/g, "");
  if (city) userData.ct = [sha256(city)];
  const name = order.getString("full_name").trim().split(/\s+/).map(plainLetters).filter((n) => n);
  if (name[0]) userData.fn = [sha256(name[0])];
  if (name.length > 1) userData.ln = [sha256(name[name.length - 1])];
  const userId = visitor.userId || order.getString("user");
  if (userId) {
    userData.external_id = [sha256(userId)];
    try {
      const email = $app.findRecordById(require(`${__hooks}/hotmix_lib.js`).USERS, userId).email();
      if (email) userData.em = [sha256(email)];
    } catch {}
  }
  if (visitor.ip && !require(`${__hooks}/hotmix_lib.js`).isPrivateIp(visitor.ip)) {
    userData.client_ip_address = visitor.ip;
  }
  if (visitor.userAgent) userData.client_user_agent = visitor.userAgent;

  const created = order.getDateTime("created");
  const createdMs = created && !created.isZero() ? created.unix() * 1000 : entry.queuedAt;
  const event = {
    event_name: "Purchase",
    event_time: Math.floor(createdMs / 1000),
    event_id: order.id,
    action_source: "website",
    event_source_url: "https://hotmix.ma/checkout/",
    user_data: userData,
    custom_data: {
      currency: "MAD",
      value: Math.round(value * 100) / 100,
      content_type: "product",
      content_ids: contents.map((c) => c.id),
      contents: contents,
      num_items: contents.reduce((n, c) => n + c.quantity, 0),
      order_id: order.id,
    },
  };
  return event;
}

function sendQueued() {
  if (!enabled()) return;
  const lib = require(`${__hooks}/hotmix_lib.js`);
  const store = $app.store();
  const all = store.getAll();
  const now = Date.now();
  for (const key in all) {
    if (String(key).indexOf(QUEUE_PREFIX) !== 0) continue;
    const seen = readEntry(all[key]);
    if (!seen || now - Number(seen.queuedAt) > MAX_AGE_MS || Number(seen.attempts) >= MAX_ATTEMPTS) {
      store.remove(key);
      continue;
    }
    if (!seen.visitor) {
      if (now - Number(seen.queuedAt) > VISITOR_WAIT_MS) store.remove(key); // not a website order
      continue;
    }
    // Claim the entry for this run, so a run that starts while Meta is slow skips it
    const entry = updateEntry(key, (e) => {
      if (Number(e.nextAt) > now) return null;
      e.nextAt = now + 5 * 60 * 1000;
      return e;
    });
    if (!entry) continue;
    let order;
    try {
      order = $app.findRecordById(lib.ORDERS, entry.orderId);
    } catch {
      // Deleted, rolled back, or (for a route that saves in a transaction) not committed yet.
      // Give a new entry its full wait before dropping it.
      if (now - Number(entry.queuedAt) > VISITOR_WAIT_MS) {
        store.remove(key);
      } else {
        updateEntry(key, (e) => {
          e.nextAt = 0;
          return e;
        });
      }
      continue;
    }
    const payload = { data: [buildEvent(order, entry)], access_token: env("HOTMIX_META_CAPI_TOKEN") };
    const testCode = env("HOTMIX_META_TEST_EVENT_CODE");
    if (testCode) payload.test_event_code = testCode;
    try {
      const res = $http.send({
        url: graphUrl(),
        method: "POST",
        body: JSON.stringify(payload),
        headers: { "content-type": "application/json" },
        timeout: 10,
      });
      if (res.statusCode >= 200 && res.statusCode < 300) {
        store.remove(key);
        continue;
      }
      $app.logger().warn("hotmix capi: Meta refused the event", "order", entry.orderId, "status", res.statusCode, "body", String(res.raw).slice(0, 500));
      // A 4xx other than rate limiting won't get better by retrying
      if (res.statusCode >= 400 && res.statusCode < 500 && res.statusCode !== 429) {
        store.remove(key);
        continue;
      }
    } catch (err) {
      $app.logger().warn("hotmix capi: could not reach Meta", "order", entry.orderId, "error", String(err));
    }
    // 1, 2, 4 ... minutes between tries, at most an hour
    const done = Date.now();
    updateEntry(key, (e) => {
      e.attempts = Number(e.attempts) + 1;
      e.nextAt = done + Math.min(Math.pow(2, e.attempts - 1), 60) * 60 * 1000;
      return e;
    });
  }
}

module.exports = {
  enabled,
  normalizePhone,
  plainLetters,
  attachVisitor,
  queuePurchase,
  sendQueued,
  buildEvent,
};
