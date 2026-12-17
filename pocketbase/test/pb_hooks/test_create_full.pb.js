// TEST ONLY: stand-in for the shop's real /api/orders/create-full, trusting the browser like #24 describes
// It reads the raw body, like the real route does, so a hook that consumes the body shows here.
routerAdd("POST", "/api/orders/create-full", (e) => {
  const raw = readerToString(e.request.body);
  if (!raw) return e.json(400, { error: "Empty request body" });
  const body = JSON.parse(raw);
  let orderId = "";
  $app.runInTransaction((tx) => {
    const order = new Record(tx.findCollectionByNameOrId("orders"));
    order.set("full_name", body.full_name);
    order.set("phone_number", body.phone_number);
    order.set("city", body.city);
    order.set("shipping_address", body.shipping_address);
    order.set("shipping_price", body.shipping_price);
    order.set("payment", body.payment);
    let total = 0;
    tx.save(order);
    (body.items || []).forEach((it) => {
      const p = tx.findRecordById("products", it.product);
      const item = new Record(tx.findCollectionByNameOrId("order_items"));
      item.set("order", order.id); item.set("product", it.product); item.set("size", it.size || "");
      item.set("color", it.color || ""); item.set("quantity", it.quantity); item.set("price", p.getFloat("price"));
      tx.save(item);
      total += p.getFloat("price") * it.quantity;
    });
    order.set("total_price", total);
    // Writes the browser's values again on the second save, as a careless route might
    order.set("shipping_price", body.shipping_price);
    order.set("payment", body.payment);
    tx.save(order);
    const pay = new Record(tx.findCollectionByNameOrId("payments"));
    pay.set("order", order.id); pay.set("method", body.payment.method); pay.set("status", body.payment.status);
    tx.save(pay);
    orderId = order.id;
  });
  return e.json(200, { order_id: orderId, merged: false });
});

// TEST ONLY: stand-in for a customer editing their order's city, again trusting the browser
routerAdd("POST", "/api/orders/{id}/edit", (e) => {
  const body = e.requestInfo().body;
  const order = $app.findRecordById("orders", e.request.pathValue("id"));
  Object.keys(body).forEach((k) => order.set(k, body[k]));
  $app.save(order);
  return e.json(200, { ok: true });
});
