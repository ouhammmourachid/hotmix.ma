# PocketBase hooks for hotmix.ma

The storefront talks to PocketBase at `admin.hotmix.ma`. The hooks that already run there
(for example `/api/orders/create-full` and `customer_orders.pb.js`) aren't in this repo.
The files in `pb_hooks/` here are **add-ons**: they sit next to your existing hooks and
don't replace any of them.

| File | Issue | What it does |
| --- | --- | --- |
| `hotmix_orders_guard.pb.js` | #24 | Sets `shipping_price` from the order's city (20 DH Casablanca, 30 DH elsewhere), and again whenever the website changes the city or the price. A new order's `payment.status`, and a new `payments` record's `status`, always start as `pending`, and the website can't change them afterwards. New order items need a whole quantity from 1 to 20, a published product, and a size and colour that the product offers. |
| `hotmix_otp_guard.pb.js` | #14 | One code per inbox every 50 s and 6 per hour (name+1@ and Gmail dots count as the same inbox). Per network address (an IPv6 /64 counts as one): 30 codes, 60 code tries and 10 new accounts per 10 minutes. After 5 wrong codes the code is deleted. Creates the customer's account when a code is asked for an unknown email. Applies however the users collection is written in the address (any capitals, or its id). |
| `hotmix_meta_capi.pb.js` | #62 | Sends each new website order to Meta's Conversions API as a `Purchase`, with the order id as the event id so Meta counts it once together with the browser Pixel. Orders typed in by the shop aren't sent. |
| `hotmix_lib.js`, `hotmix_capi_lib.js` | | Shared code and settings (limits, prices, collection names). |

They work as record hooks, so they apply inside your existing order route without changing it.

**The shop's own edits are left alone** when they go through PocketBase's records API: the
dashboard, or `/api/collections/...` and `/api/batch` signed in as a superuser. There you can
still give free shipping, mark an order paid, or edit an old order. If your admin tools sign
in as an ordinary user account instead, put those accounts' ids in the `HOTMIX_STAFF_USER_IDS`
environment variable (comma-separated).

Saves made by your own custom routes, cron jobs or other hooks follow the website's rules,
even when a superuser calls the route. If one of your existing hooks sets a payment status or
a special shipping price (for example a route that marks an order paid), add one line before
its `$app.save(record)`:

```js
require(`${__hooks}/hotmix_lib.js`).markStaffSave(record);
```

Each time a rule changes a value the website sent on an existing order, PocketBase's logs
(Dashboard > Logs) show a warning starting with `hotmix:`, so you can spot this.
They use the hook API that PocketBase introduced in v0.23, and were tested on v0.40.6. Check your server's version on the dashboard before you copy them (the version shows at the bottom of the left menu).

## Deploy

1. **Back up `pb_data`** (or take a snapshot in your hosting panel).
2. Check the names at the top of `pb_hooks/hotmix_lib.js` match your collections:
   `orders`, `payments`, `products`, `users`. Order items are found by their fields
   (`product` relation to `products` and a numeric `quantity`), so their collection's name
   doesn't matter. Size and colour are checked when the item has a `size` or `color` field.
3. Copy the five files from `pb_hooks/` into the server's `pb_hooks` folder, next to your
   existing hooks. PocketBase reloads hooks by itself; otherwise restart it.
4. Place a test order and sign in with a code on the live site.

Deploy these hooks **before** (or together with) the storefront change in the same pull
request. The storefront now counts on the server to create new customers' accounts.

To undo: delete the five files. Your collections and rules aren't changed by adding or
removing them. While they run they do write data: they create customer accounts when a code is
asked for, and they correct the shipping price and payment status of website orders.

## Settings to change in the PocketBase dashboard

- **Settings > Application > User IP proxy headers.** Required if PocketBase sits behind
  Cloudflare or another proxy: add the header that holds the visitor's address
  (`CF-Connecting-IP` for Cloudflare, otherwise usually `X-Forwarded-For`). Without it every
  visitor looks like the proxy, and many real customers would share one set of per-address
  limits. (A proxy on a private address is the exception: private addresses aren't limited.)
  - Leave **"Use leftmost IP"** off. The leftmost address in `X-Forwarded-For` is whatever
    the visitor typed, so turning it on lets anyone skip the per-address limits.
  - Only trust `CF-Connecting-IP` if the server accepts traffic from Cloudflare alone
    (firewall). Otherwise a visitor who reaches the server directly can set it themselves.
- **Collections > users > API rules > Create rule:** set it to superusers only (lock it)
  **after** deploying `hotmix_otp_guard.pb.js`. Accounts are then only created by the hook,
  under its limits. The storefront already copes with this: it carries on to the code request
  when the create is refused.
- Optional, CAPTCHA (#14): Cloudflare Turnstile needs a Cloudflare account and a site key.
  It isn't set up here.

## Meta Conversions API (#62)

Nothing is sent until these environment variables are set on the PocketBase server, then
PocketBase is restarted:

| Variable | Value |
| --- | --- |
| `HOTMIX_META_PIXEL_ID` | The Pixel (dataset) id from Events Manager |
| `HOTMIX_META_CAPI_TOKEN` | Events Manager > your Pixel > Settings > Conversions API > Generate access token |
| `HOTMIX_META_TEST_EVENT_CODE` | Optional: the code from Events Manager > Test events, while checking. Remove it afterwards. |
| `HOTMIX_META_GRAPH_VERSION` | Optional, defaults to `v26.0` |

Events wait in memory and go out within a minute, so placing an order is never slowed down
by Meta. If Meta can't be reached, the event is tried again after 1, 2, 4 ... minutes (at most
an hour apart) for up to a day. Events still waiting when PocketBase restarts are lost. Each
event carries the order value (items plus shipping) in MAD, the product ids, and the
customer's phone, email (when signed in), name and city hashed with SHA-256, as Meta requires,
plus their network address and browser unhashed, as Meta also asks.

To check: set `HOTMIX_META_TEST_EVENT_CODE`, place an order, and look for a `Purchase`
marked "Server" and "Deduplicated" next to the browser one in Events Manager > Test events.

## Still sent by the storefront (#24)

Checkout still sends `shipping_price` and `payment.status`, so orders keep working if the
storefront goes live before these hooks. Once the hooks run, PocketBase ignores both values.
After that they can be removed from `src/app/(main)/checkout/page.tsx`.

## Test

`test/smoke.sh` starts a throwaway local PocketBase with a small stand-in schema and order
route (`test/`), copies these hooks in, and checks every rule above, including what would be
sent to Meta. It never touches the live server.

```bash
POCKETBASE_BIN=/path/to/pocketbase ./pocketbase/test/smoke.sh
```

Never copy `test/pb_hooks` or `test/pb_migrations` to the server: they're the stand-ins.
