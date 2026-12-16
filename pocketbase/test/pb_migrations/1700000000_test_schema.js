// TEST ONLY: a small stand-in for the shop's schema, used by smoke.sh. Never deploy this.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new TextField({ name: "username", max: 40, pattern: "^[a-z0-9_]+$" }));
  users.addIndex("idx_username", true, "username", "");
  users.otp.enabled = true;
  users.createRule = "";
  app.save(users);

  const sizes = new Collection({ type: "base", name: "sizes", listRule: "", viewRule: "", fields: [{ type: "text", name: "name" }] });
  app.save(sizes);
  const colors = new Collection({ type: "base", name: "available_colors", listRule: "", viewRule: "", fields: [{ type: "text", name: "name" }] });
  app.save(colors);
  const products = new Collection({
    type: "base", name: "products", listRule: "", viewRule: "",
    fields: [
      { type: "text", name: "name" },
      { type: "select", name: "status", values: ["published", "archived"], maxSelect: 1 },
      { type: "number", name: "price" },
      { type: "relation", name: "sizes", collectionId: sizes.id, maxSelect: 10 },
      { type: "relation", name: "colors", collectionId: colors.id, maxSelect: 10 },
    ],
  });
  app.save(products);
  const orders = new Collection({
    type: "base", name: "orders",
    fields: [
      { type: "text", name: "full_name" },
      { type: "text", name: "phone_number" },
      { type: "text", name: "city" },
      { type: "text", name: "shipping_address" },
      { type: "number", name: "shipping_price" },
      { type: "number", name: "total_price" },
      { type: "json", name: "payment" },
      { type: "relation", name: "user", collectionId: users.id, maxSelect: 1 },
      { type: "autodate", name: "created", onCreate: true },
    ],
  });
  app.save(orders);
  const items = new Collection({
    type: "base", name: "order_items",
    fields: [
      { type: "relation", name: "order", collectionId: orders.id, maxSelect: 1 },
      { type: "relation", name: "product", collectionId: products.id, maxSelect: 1 },
      { type: "relation", name: "size", collectionId: sizes.id, maxSelect: 1 },
      { type: "relation", name: "color", collectionId: colors.id, maxSelect: 1 },
      { type: "number", name: "quantity" },
      { type: "number", name: "price" },
    ],
  });
  app.save(items);
  const payments = new Collection({
    type: "base", name: "payments",
    fields: [
      { type: "relation", name: "order", collectionId: orders.id, maxSelect: 1 },
      { type: "text", name: "method" },
      { type: "select", name: "status", values: ["pending", "completed", "failed"], maxSelect: 1 },
    ],
  });
  app.save(payments);

  const mk = (col, data) => { const r = new Record(col); for (const k in data) r.set(k, data[k]); app.save(r); return r; };
  const s = mk(sizes, { id: "size00000000s01", name: "S" });
  const m = mk(sizes, { id: "size00000000m02", name: "M" });
  const other = mk(sizes, { id: "size0000000xl03", name: "XL" });
  const black = mk(colors, { id: "color0000black1", name: "Black" });
  mk(products, { id: "proddress000001", name: "Dress", status: "published", price: 199, sizes: [s.id, m.id], colors: [black.id] });
  mk(products, { id: "prodbag00000002", name: "Bag", status: "published", price: 99, sizes: [], colors: [] });
  mk(products, { id: "prodold00000003", name: "Old", status: "archived", price: 50, sizes: [], colors: [] });
});
