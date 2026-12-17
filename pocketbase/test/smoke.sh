#!/usr/bin/env bash
# Checks the hotmix_*.pb.js hooks on a throwaway local PocketBase with a stand-in schema.
# Nothing here touches the live server.
#
#   POCKETBASE_BIN=/path/to/pocketbase ./pocketbase/test/smoke.sh
#
# Needs curl, python3 and node (or bun).
set -euo pipefail

PB_BIN="${POCKETBASE_BIN:?Set POCKETBASE_BIN to a PocketBase binary (v0.23 or newer)}"
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
PORT="${PORT:-8097}"
META_PORT="${META_PORT:-9917}"
URL="http://127.0.0.1:$PORT"
JS_RUNTIME="$(command -v node || command -v bun)"

KEEP_WORK=0
cleanup() {
  [ -n "${PB_PID:-}" ] && kill "$PB_PID" 2>/dev/null || true
  [ -n "${META_PID:-}" ] && kill "$META_PID" 2>/dev/null || true
  [ "$KEEP_WORK" = 1 ] || rm -rf "$WORK"
}
trap cleanup EXIT

mkdir -p "$WORK/pb_hooks" "$WORK/pb_migrations"
cp "$HERE"/../pb_hooks/*.js "$WORK/pb_hooks/"
cp "$HERE"/pb_hooks/*.js "$WORK/pb_hooks/"
cp "$HERE"/pb_migrations/*.js "$WORK/pb_migrations/"

"$JS_RUNTIME" "$HERE/meta-stand-in.js" "$WORK/meta.log" "$META_PORT" &
META_PID=$!

HOTMIX_META_PIXEL_ID=123 HOTMIX_META_CAPI_TOKEN=test-token HOTMIX_META_GRAPH_URL="http://127.0.0.1:$META_PORT" \
  "$PB_BIN" serve --http "127.0.0.1:$PORT" --dir "$WORK/pb_data" --hooksDir "$WORK/pb_hooks" \
  --migrationsDir "$WORK/pb_migrations" > "$WORK/pb.log" 2>&1 &
PB_PID=$!
for _ in $(seq 1 30); do curl -fs "$URL/api/health" >/dev/null 2>&1 && break; sleep 1; done

"$PB_BIN" superuser upsert smoke@example.com smoke-password-123 --dir "$WORK/pb_data" >/dev/null
TOKEN=$(curl -s -X POST "$URL/api/collections/_superusers/auth-with-password" -H 'content-type: application/json' \
  -d '{"identity":"smoke@example.com","password":"smoke-password-123"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
# Let the per-address limits see a public address in X-Forwarded-For
curl -fs -o /dev/null -X PATCH "$URL/api/settings" -H "Authorization: $TOKEN" -H 'content-type: application/json' \
  -d '{"trustedProxy":{"headers":["X-Forwarded-For"],"useLeftmostIP":true}}'

FAILED=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected '$2', got '$3'"; FAILED=1; fi
}
status() { curl -s -o /dev/null -w "%{http_code}" "$@"; }
order() {
  curl -s -X POST "$URL/api/orders/create-full" -H 'content-type: application/json' \
    -H 'User-Agent: SmokeTest/1.0' -H "X-Forwarded-For: ${2:-105.66.1.2}" -d "$1"
}
admin_get() { curl -s "$URL/api/collections/$1/records?$2" -H "Authorization: $TOKEN"; }
field() { python3 -c "import sys,json;print(json.load(sys.stdin)$1)"; }

DRESS='"product":"proddress000001","size":"size00000000s01","color":"color0000black1"'
BASE='"full_name":"Sara Alami","phone_number":"0612345678","shipping_address":"1 rue Test"'

echo "#24 orders"
ID=$(order "{$BASE,\"city\":\"Rabat\",\"shipping_price\":0,\"payment\":{\"method\":\"At Delivery\",\"status\":\"completed\"},\"items\":[{$DRESS,\"quantity\":2}]}" | field '["order_id"]')
check "shipping set from the city, not the browser" "30" "$(admin_get orders "filter=(id='$ID')" | field '["items"][0]["shipping_price"]')"
check "order payment starts pending" "pending" "$(admin_get orders "filter=(id='$ID')" | field '["items"][0]["payment"]["status"]')"
check "payment record starts pending" "pending" "$(admin_get payments "filter=(order='$ID')" | field '["items"][0]["status"]')"
curl -fs -o /dev/null -X POST "$URL/api/orders/$ID/edit" -H 'content-type: application/json' -d '{"city":"Casablanca","shipping_price":0,"payment":{"method":"At Delivery","status":"completed"}}'
check "shipping follows the customer's city change" "20" "$(admin_get orders "filter=(id='$ID')" | field '["items"][0]["shipping_price"]')"
check "the customer can't mark the order paid" "pending" "$(admin_get orders "filter=(id='$ID')" | field '["items"][0]["payment"]["status"]')"
bad() { order "{$BASE,\"city\":\"Fes\",\"shipping_price\":30,\"payment\":{\"method\":\"At Delivery\",\"status\":\"pending\"},\"items\":[$1]}" | field '["status"]'; }
check "size of another product refused" "400" "$(bad "{\"product\":\"proddress000001\",\"size\":\"size0000000xl03\",\"color\":\"color0000black1\",\"quantity\":1}")"
check "missing size refused" "400" "$(bad "{\"product\":\"proddress000001\",\"color\":\"color0000black1\",\"quantity\":1}")"
check "quantity 0 refused" "400" "$(bad "{\"product\":\"prodbag00000002\",\"quantity\":0}")"
check "quantity 1000 refused" "400" "$(bad "{\"product\":\"prodbag00000002\",\"quantity\":1000}")"
check "archived product refused" "400" "$(bad "{\"product\":\"prodold00000003\",\"quantity\":1}")"
check "refused orders leave nothing behind" "1" "$(admin_get orders "" | field '["totalItems"]')"
check "refused item says which kind of problem" "item_invalid" "$(order "{$BASE,\"city\":\"Fes\",\"shipping_price\":30,\"payment\":{\"method\":\"At Delivery\",\"status\":\"pending\"},\"items\":[{\"product\":\"prodbag00000002\",\"quantity\":0}]}" | field '["data"]["hotmix_order_item"]["code"]')"
check "the code also leads the message, for routes that pass on only the message" "[item_invalid]" "$(order "{$BASE,\"city\":\"Fes\",\"shipping_price\":30,\"payment\":{\"method\":\"At Delivery\",\"status\":\"pending\"},\"items\":[{\"product\":\"prodbag00000002\",\"quantity\":0}]}" | field '["message"].split(" ")[0]')"
STAFF_ID=$(curl -s -X POST "$URL/api/collections/orders/records" -H "Authorization: $TOKEN" -H 'content-type: application/json' \
  -d '{"full_name":"Shop Order","phone_number":"0611111111","city":"Rabat","shipping_price":0,"payment":{"method":"At Delivery","status":"completed"}}' | field '["id"]')
check "the shop's own order keeps its free shipping" "0" "$(admin_get orders "filter=(id='$STAFF_ID')" | field '["items"][0]["shipping_price"]')"
check "the shop's own order keeps its payment status" "completed" "$(admin_get orders "filter=(id='$STAFF_ID')" | field '["items"][0]["payment"]["status"]')"
curl -fs -o /dev/null -X PATCH "$URL/api/collections/orders/records/$ID" -H "Authorization: $TOKEN" -H 'content-type: application/json' -d '{"payment":{"method":"At Delivery","status":"completed"}}'
check "the shop can mark a website order paid" "completed" "$(admin_get orders "filter=(id='$ID')" | field '["items"][0]["payment"]["status"]')"

echo "#14 login codes"
U="$URL/api/collections/users"
otp() { status -X POST "$U/request-otp" -H 'content-type: application/json' -H "X-Forwarded-For: ${2:-41.250.9.9}" -d "{\"email\":\"$1\"}"; }
check "first code sent" "200" "$(otp new.shopper@example.com)"
check "account created on the server" "1" "$(admin_get users "filter=(email='new.shopper@example.com')" | field '["totalItems"]')"
check "second code right away refused" "429" "$(otp new.shopper@example.com)"
curl -fs -o /dev/null -X POST "$U/records" -H 'content-type: application/json' \
  -d '{"email":"Mixed.Case@Example.com","username":"mixed_case","password":"x1234567890","passwordConfirm":"x1234567890"}'
otp mixed.case@example.com >/dev/null
check "another spelling of the same inbox waits too" "429" "$(otp new.shopper+2@example.com)"
check "no second account for other capitals" "1" "$(admin_get users "filter=(email:lower='mixed.case@example.com')" | field '["totalItems"]')"
check "limits apply however the collection is written" "429 429" "$(status -X POST "$URL/api/collections/USERS/request-otp" -H 'content-type: application/json' -d '{"email":"new.shopper@example.com"}') $(status -X POST "$URL/api/collections/_pb_users_auth_/request-otp" -H 'content-type: application/json' -d '{"email":"new.shopper@example.com"}')"
newcode() { curl -s -X POST "$U/request-otp" -H 'content-type: application/json' -H 'X-Forwarded-For: 41.250.8.8' -d "{\"email\":\"$1\"}" | field '["otpId"]'; }
try_code() { status -X POST "$URL/api/collections/${3:-users}/auth-with-otp" -H 'content-type: application/json' -d "{\"otpId\":\"$1\",\"password\":\"$2\"}"; }
real_code() { curl -s "$URL/test/otp/$1" | field '["code"]'; }
OTP_ID=$(newcode right.code@example.com)
CODES=""
for i in 1 2 3 4; do CODES="$CODES$(try_code "$OTP_ID" "00000$i") "; done
check "the right code still works after four wrong ones" "400 400 400 400 200" "$CODES$(try_code "$OTP_ID" "$(real_code "$OTP_ID")")"
OTP_ID=$(newcode wrong.codes@example.com)
CODES=""
for i in 1 2 3 4 5; do CODES="$CODES$(try_code "$OTP_ID" "00000$i" _pb_users_auth_) "; done
check "five wrong codes (by the collection id), then even the right one is refused" "400 400 400 400 400 400" "$CODES$(try_code "$OTP_ID" "$(real_code "$OTP_ID")")"
check "code deleted after five wrong tries" "404" "$(status "$URL/api/collections/_otps/records/$OTP_ID" -H "Authorization: $TOKEN")"
BEFORE=$(curl -s "$URL/test/store-count/otp_fail" | field '["count"]')
for i in 1 2 3; do try_code "made0up0id00000$i" 123456 >/dev/null; done
check "a made-up code id stores nothing" "$BEFORE" "$(curl -s "$URL/test/store-count/otp_fail" | field '["count"]')"
CODES=""
for i in $(seq 1 31); do CODES="$(otp "spam$i@example.com" 41.250.2.2)"; done
check "31st code from one address refused" "429" "$CODES"
SIGNUPS=""
for i in $(seq 1 11); do
  SIGNUPS=$(status -X POST "$U/records" -H 'content-type: application/json' -H 'X-Forwarded-For: 41.250.1.1' \
    -d "{\"email\":\"bulk$i@example.com\",\"username\":\"bulk$i\",\"password\":\"x1234567890\",\"passwordConfirm\":\"x1234567890\"}")
done
check "11th sign-up from one address refused" "429" "$SIGNUPS"

echo "#62 Conversions API (waits for the next minute)"
WEB_ID=$(order "{$BASE,\"city\":\"Marrakech\",\"shipping_price\":30,\"payment\":{\"method\":\"At Delivery\",\"status\":\"pending\"},\"items\":[{\"product\":\"prodbag00000002\",\"quantity\":2}]}" | field '["order_id"]')
curl -fs -o /dev/null -X POST "$URL/api/collections/orders/records" -H "Authorization: $TOKEN" -H 'content-type: application/json' \
  -d '{"full_name":"Phone Order","phone_number":"0699999999","city":"Fes"}'
for _ in $(seq 1 75); do grep -q "$WEB_ID" "$WORK/meta.log" 2>/dev/null && break; sleep 1; done
sleep 2
for _ in $(seq 1 10); do grep -q "$ID" "$WORK/meta.log" 2>/dev/null && break; sleep 1; done
check "two website orders sent, the hand-entered one not" "2" "$(grep -c '^POST ' "$WORK/meta.log" || true)"
EVENT=$(grep "\"event_id\":\"$WEB_ID\"" "$WORK/meta.log")
check "event id is the order id" "$WEB_ID" "$(echo "$EVENT" | field '["data"][0]["event_id"]')"
check "value is items plus shipping" "228" "$(echo "$EVENT" | field '["data"][0]["custom_data"]["value"]')"
check "visitor address passed on" "105.66.1.2" "$(echo "$EVENT" | field '["data"][0]["user_data"]["client_ip_address"]')"

if [ "$FAILED" = 1 ]; then echo; echo "Some checks failed. PocketBase log: $WORK/pb.log"; KEEP_WORK=1; exit 1; fi
echo; echo "All checks passed."
