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
onRecordAfterCreateSuccess((e) => {
  try {
    const capi = require(`${__hooks}/hotmix_capi_lib.js`);
    const lib = require(`${__hooks}/hotmix_lib.js`);
    if (capi.enabled() && !lib.isStaffSave(e.record)) capi.queuePurchase(e.record);
  } catch (err) {
    $app.logger().warn("hotmix capi: could not queue the purchase", "error", String(err));
  }
  e.next();
}, require(`${__hooks}/hotmix_lib.js`).ORDERS);

// ...and the website's order route, once it has succeeded, says who placed it. The order record
// itself doesn't know the browser.
routerUse((e) => {
  if (e.request.method !== "POST" || e.request.url.path !== "/api/orders/create-full") return e.next();
  const capi = require(`${__hooks}/hotmix_capi_lib.js`);
  if (!capi.enabled()) return e.next();
  let body = {};
  try {
    body = e.requestInfo().body || {};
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
