/// <reference path="../pb_data/types.d.ts" />

// #24: the server, not the browser, decides what an order costs and whether it's paid.
//
// These are record hooks, so they run whenever an order is saved, including inside your
// existing /api/orders/create-full route, without replacing it:
// - shipping_price is set from the order's city, and again whenever the website changes either
// - a new order's payment, and a new record in "payments", always start as "pending", and
//   only the shop can change that status afterwards
// - new order items need a whole quantity from 1 to 20, a published product, and a size and
//   colour that product offers
//
// None of this applies to saves made by the shop: the PocketBase dashboard, anything signed in
// as a superuser, or the accounts in HOTMIX_STAFF_USER_IDS (see hotmix_lib.js).

const hotmix = require(`${__hooks}/hotmix_lib.js`);

// Mark the shop's own saves before they reach the hooks below. No collection name, so this
// covers orders, payments and order items whatever their names.
onRecordCreateRequest((e) => {
  require(`${__hooks}/hotmix_lib.js`).markRequestSave(e);
  e.next();
});

onRecordUpdateRequest((e) => {
  require(`${__hooks}/hotmix_lib.js`).markRequestSave(e);
  e.next();
});

onRecordCreate((e) => {
  const lib = require(`${__hooks}/hotmix_lib.js`);
  if (!lib.isStaffSave(e.record)) {
    lib.enforceShipping(e.record);
    lib.forcePendingPayment(e.record, "payment");
    lib.forcePendingPayment(e.record, "payment_status");
  }
  e.next();
}, hotmix.ORDERS);

onRecordUpdate((e) => {
  const lib = require(`${__hooks}/hotmix_lib.js`);
  if (!lib.isStaffSave(e.record)) {
    // Only when the city or the price changes, so free shipping the shop gave an order
    // survives the customer editing something else
    const before = e.record.original();
    if (before.getString("city") !== e.record.getString("city") || before.getFloat("shipping_price") !== e.record.getFloat("shipping_price")) {
      lib.enforceShipping(e.record);
    }
    lib.keepPaymentStatus(e.record, "payment");
    lib.keepPaymentStatus(e.record, "payment_status");
  }
  e.next();
}, hotmix.ORDERS);

onRecordCreate((e) => {
  const lib = require(`${__hooks}/hotmix_lib.js`);
  if (!lib.isStaffSave(e.record)) lib.forcePendingPayment(e.record, "status");
  e.next();
}, hotmix.PAYMENTS);

onRecordUpdate((e) => {
  const lib = require(`${__hooks}/hotmix_lib.js`);
  if (!lib.isStaffSave(e.record)) lib.keepPaymentStatus(e.record, "status");
  e.next();
}, hotmix.PAYMENTS);

// No collection name: order items are recognised by their fields (see isOrderItem)
onRecordCreate((e) => {
  const lib = require(`${__hooks}/hotmix_lib.js`);
  if (!lib.isStaffSave(e.record) && lib.isOrderItem(e.record)) lib.validateOrderItem(e.record, true);
  e.next();
});

// A changed product, size or colour is checked again. A change of quantity alone only checks
// the quantity, so an older item whose product has since changed its sizes stays editable.
onRecordUpdate((e) => {
  const lib = require(`${__hooks}/hotmix_lib.js`);
  if (!lib.isStaffSave(e.record) && lib.isOrderItem(e.record)) {
    const before = e.record.original();
    const changed = (f) => lib.hasField(e.record, f) && before.getString(f) !== e.record.getString(f);
    if (changed("product") || changed("size") || changed("color")) lib.validateOrderItem(e.record, false);
    else if (changed("quantity")) lib.validateQuantity(e.record);
  }
  e.next();
});
