/// <reference path="../pb_data/types.d.ts" />

// #62: send each new order to Meta's Conversions API as a Purchase, so purchases that the
// browser Pixel misses (iOS, in-app browsers, ad blockers) still reach Meta.
//
// The event id is the order id, the same id the storefront gives the browser's Purchase
// event, so Meta counts each order once. Nothing is sent unless these are set on the
// PocketBase server:
//   HOTMIX_META_PIXEL_ID       the Pixel (dataset) id
//   HOTMIX_META_CAPI_TOKEN     a Conversions API access token for that Pixel
//   HOTMIX_META_TEST_EVENT_CODE  optional, from Events Manager > Test events
//
// Events wait in memory and go out within a minute, so placing an order is never slowed
// down or broken by Meta. Events still waiting when the server restarts are lost.
//
// Only new orders placed on the website are sent: items merged into an earlier order are sent
// by the browser alone, and orders the shop enters by hand aren't sent at all.

// Every new order waits briefly in the queue...
//
// This is queued once the save itself has run, not from onRecordAfterCreateSuccess: PocketBase
// loads hook files in no fixed order, and an after-create handler elsewhere that doesn't call
// e.next() (the shop's notifications.pb.js is one) would skip this one on some restarts. Every
// handler on the save itself has to call e.next(), or the order wouldn't be saved. If the save
// is rolled back later, the queued order isn't found and is dropped.
onRecordCreate((e) => {
  e.next();
  try {
    const capi = require(`${__hooks}/hotmix_capi_lib.js`);
    const lib = require(`${__hooks}/hotmix_lib.js`);
    if (capi.enabled() && !lib.isStaffSave(e.record)) capi.queuePurchase(e.record);
  } catch (err) {
    $app.logger().warn("hotmix capi: could not queue the purchase", "error", String(err));
  }
}, require(`${__hooks}/hotmix_lib.js`).ORDERS);

// ...and the website's order route, once it has succeeded, says who placed it. The order record
// itself doesn't know the browser.
routerUse((e) => {
  if (e.request.method !== "POST" || e.request.url.path !== "/api/orders/create-full") return e.next();
  const capi = require(`${__hooks}/hotmix_capi_lib.js`);
  if (!capi.enabled()) return e.next();
  // Read the raw body the same way the route does, parse it here, then rewind it so the route
  // reads it whole. requestInfo() would parse a form body for good, and can stop part way through
  // a body it can't parse, leaving the route an empty body.
  let body = {};
  let raw = "";
  try {
    // No size cap here: a cap would cut a long body short, and reread() would then lose the rest.
    raw = readerToString(e.request.body);
  } catch {}
  try {
    if (typeof e.request.body.reread === "function") e.request.body.reread();
  } catch {}
  try {
    body = JSON.parse(raw) || {};
  } catch {}
  e.next();
  // Only when the route answered with success (it may answer an error without throwing)
  try {
    if (e.status() >= 300) return;
  } catch {}
  try {
    capi.attachVisitor(body.phone_number, {
      ip: e.realIP(),
      userAgent: e.request.header.get("User-Agent"),
      userId: e.auth ? e.auth.id : "",
    });
  } catch (err) {
    $app.logger().warn("hotmix capi: could not note who placed the order", "error", String(err));
  }
});

cronAdd("hotmix_meta_capi_send", "* * * * *", () => {
  require(`${__hooks}/hotmix_capi_lib.js`).sendQueued();
});
