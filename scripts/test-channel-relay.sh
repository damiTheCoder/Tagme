#!/usr/bin/env bash
# Integration checks for the Node-RED relay endpoints.
#
# Baseline (no extra flags):
#   TAGLY_SECRET=... TEST_PHONE_NUMBER_ID=... ./scripts/test-channel-relay.sh
#
# Optional groups:
#   RUN_DB_TESTS=1             phone normalization, disconnected tenant, DB assertions
#   RUN_DEGRADED_TEST=1        requires the server to have an INVALID AI key
#   RUN_AI_TEST=1              real AI reply + identical replay
#   RUN_ORDER_IDEMPOTENCY_TEST=1  requires RUN_AI_TEST; creates one test order
#   RUN_PREVIOUS_SECRET_TEST=1 requires the server to run with TAGLY_SECRET_PREVIOUS
#
# SERVER_LOG=/path/to/server.log  optional: asserts the previous-secret warning.

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"

if [ -f .env.local ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env.local
  set +a
fi

: "${TAGLY_SECRET:?set TAGLY_SECRET or run from the repo with .env.local}"
: "${TEST_PHONE_NUMBER_ID:?set TEST_PHONE_NUMBER_ID to a connected business number id}"

TEST_SENDER_ID="${TEST_SENDER_ID:-2348000000000}"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

SUPABASE_URL="${NEXT_PUBLIC_SUPABASE_URL:-}"
SERVICE_KEY="${SUPABASE_SERVICE_ROLE_KEY:-}"
have_db=0
[ -n "$SUPABASE_URL" ] && [ -n "$SERVICE_KEY" ] && have_db=1

BUSINESS_ID=""
ORIG_CONNECTED="false"
TEST_CUSTOMERS=()
TEST_ORDERS=()

rest_get() {
  curl -sS "$SUPABASE_URL/rest/v1/$1" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY"
}
rest_post() {
  curl -sS -X POST "$SUPABASE_URL/rest/v1/$1" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY" \
    -H 'Content-Type: application/json' \
    -H 'Prefer: return=representation' \
    -d "$2"
}
rest_patch() {
  curl -sS -X PATCH "$SUPABASE_URL/rest/v1/$1" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY" \
    -H 'Content-Type: application/json' \
    -H 'Prefer: return=minimal' \
    -d "$2"
}
rest_delete() {
  curl -sS -X DELETE "$SUPABASE_URL/rest/v1/$1" \
    -H "apikey: $SERVICE_KEY" \
    -H "Authorization: Bearer $SERVICE_KEY" \
    -H 'Prefer: return=minimal'
}

cleanup() {
  if [ "$have_db" = 1 ] && [ -n "$BUSINESS_ID" ]; then
    for norm in "${TEST_CUSTOMERS[@]:-}"; do
      [ -n "$norm" ] && rest_delete "customers?business_id=eq.$BUSINESS_ID&phone_normalized=eq.$norm" >/dev/null || true
    done
    for mid in "${TEST_ORDERS[@]:-}"; do
      [ -n "$mid" ] && rest_delete "orders?business_id=eq.$BUSINESS_ID&meta_message_id=eq.$mid" >/dev/null || true
    done
    rest_patch "businesses?whatsapp_phone_number_id=eq.$TEST_PHONE_NUMBER_ID" \
      "{\"whatsapp_connected\":$ORIG_CONNECTED}" >/dev/null || true
  fi
}
trap cleanup EXIT

pass=0
fail=0
skip=0

ok() { echo "ok   $1"; pass=$((pass + 1)); }
bad() { echo "FAIL $1"; [ -n "${2:-}" ] && echo "     $2"; fail=$((fail + 1)); }
skipped() { echo "skip $1"; skip=$((skip + 1)); }

expect_code() {
  local expected="$1"
  local label="$2"
  shift 2
  local code
  code="$(curl -sS -o "$TMP" -w '%{http_code}' "$@")"
  if [ "$code" = "$expected" ]; then
    ok "$label -> $code"
  else
    bad "$label -> $code (expected $expected)" "$(cat "$TMP")"
  fi
}

echo "Relay endpoint checks against $BASE_URL"

if [ "$have_db" = 1 ]; then
  BIZ_JSON="$(rest_get "businesses?whatsapp_phone_number_id=eq.$TEST_PHONE_NUMBER_ID&select=id,whatsapp_connected")"
  BUSINESS_ID="$(echo "$BIZ_JSON" | jq -r '.[0].id // empty')"
  ORIG_CONNECTED="$(echo "$BIZ_JSON" | jq -r '.[0].whatsapp_connected // false')"
  if [ -z "$BUSINESS_ID" ]; then
    echo "FAIL could not resolve business for phone_number_id=$TEST_PHONE_NUMBER_ID"
    exit 1
  fi
  # Temporarily connect the test tenant so the 200 check is meaningful.
  rest_patch "businesses?whatsapp_phone_number_id=eq.$TEST_PHONE_NUMBER_ID" \
    '{"whatsapp_connected":true}' >/dev/null
fi

expect_code 401 "channel-account without secret" \
  "$BASE_URL/api/channel-account?phone_number_id=$TEST_PHONE_NUMBER_ID"

expect_code 400 "channel-account without phone_number_id" \
  -H "Authorization: Bearer $TAGLY_SECRET" \
  "$BASE_URL/api/channel-account"

expect_code 404 "channel-account unknown number" \
  -H "Authorization: Bearer $TAGLY_SECRET" \
  "$BASE_URL/api/channel-account?phone_number_id=000000000000000"

if [ "$have_db" = 1 ] || [ "${TEST_TENANT_CONNECTED:-0}" = "1" ]; then
  expect_code 200 "channel-account known number" \
    -H "Authorization: Bearer $TAGLY_SECRET" \
    "$BASE_URL/api/channel-account?phone_number_id=$TEST_PHONE_NUMBER_ID"
else
  skipped "channel-account known number (set RUN_DB_TESTS=1 or TEST_TENANT_CONNECTED=1)"
fi

expect_code 401 "channel-message without secret" \
  -X POST "$BASE_URL/api/channel-message" \
  -H 'Content-Type: application/json' \
  -d '{"channel":"whatsapp","channel_account_id":"x","sender_id":"y","message":"hi"}'

expect_code 400 "channel-message missing fields" \
  -X POST "$BASE_URL/api/channel-message" \
  -H "Authorization: Bearer $TAGLY_SECRET" \
  -H 'Content-Type: application/json' \
  -d '{"channel":"whatsapp"}'

expect_code 400 "channel-message wrong channel" \
  -X POST "$BASE_URL/api/channel-message" \
  -H "Authorization: Bearer $TAGLY_SECRET" \
  -H 'Content-Type: application/json' \
  -d '{"channel":"instagram","channel_account_id":"x","sender_id":"y","message":"hi"}'

expect_code 404 "channel-message unknown tenant" \
  -X POST "$BASE_URL/api/channel-message" \
  -H "Authorization: Bearer $TAGLY_SECRET" \
  -H 'Content-Type: application/json' \
  -d '{"channel":"whatsapp","channel_account_id":"000000000000000","sender_id":"2348000000000","message":"hi"}'

# ---------------------------------------------------------------------------
# FIX 3: phone normalization (same human reuses one customer row)
# ---------------------------------------------------------------------------
if [ "$have_db" = 1 ]; then
  NORM_DISPLAY='+2348012345678'
  NORM_KEY='2348012345678'
  NORM_MID="test-norm-$(date +%s)"
  TEST_CUSTOMERS+=("$NORM_KEY")

  rest_delete "customers?business_id=eq.$BUSINESS_ID&phone_normalized=eq.$NORM_KEY" >/dev/null || true

  CREATED="$(rest_post "customers" "{\"business_id\":\"$BUSINESS_ID\",\"phone\":\"$NORM_DISPLAY\",\"phone_normalized\":\"$NORM_KEY\",\"name\":\"Normalization Test\"}")"
  CUSTOMER_ID="$(echo "$CREATED" | jq -r '.[0].id // empty')"

  if [ -z "$CUSTOMER_ID" ]; then
    bad "phone normalization setup (could not insert customer)"
  else
    CODE="$(curl -sS -o "$TMP" -w '%{http_code}' -X POST "$BASE_URL/api/channel-message" \
      -H "Authorization: Bearer $TAGLY_SECRET" \
      -H 'Content-Type: application/json' \
      -d "{\"channel\":\"whatsapp\",\"channel_account_id\":\"$TEST_PHONE_NUMBER_ID\",\"sender_id\":\"$NORM_KEY\",\"sender_name\":\"Normalization Test\",\"message\":\"hello from a normalized number\",\"message_id\":\"$NORM_MID\"}")"

    MATCHES="$(rest_get "customers?business_id=eq.$BUSINESS_ID&phone_normalized=eq.$NORM_KEY&select=id" | jq 'length')"
    MATCH_ID="$(rest_get "customers?business_id=eq.$BUSINESS_ID&phone_normalized=eq.$NORM_KEY&select=id" | jq -r '.[0].id // empty')"

    if [ "$CODE" = "200" ] && [ "$MATCHES" = "1" ] && [ "$MATCH_ID" = "$CUSTOMER_ID" ]; then
      ok "phone normalization reuses customer $CUSTOMER_ID"
    else
      bad "phone normalization (http=$CODE rows=$MATCHES id=$MATCH_ID expected=$CUSTOMER_ID)" "$(cat "$TMP")"
    fi
  fi
else
  skipped "phone normalization (RUN_DB_TESTS=1 required)"
fi

# ---------------------------------------------------------------------------
# FIX 2: degraded reply returns 200 + safe text and persists an assistant row
# ---------------------------------------------------------------------------
if [ "${RUN_DEGRADED_TEST:-0}" = "1" ]; then
  DEG_SENDER='2348999999999'
  DEG_MID="test-degraded-$(date +%s)"
  TEST_CUSTOMERS+=("$DEG_SENDER")

  CODE="$(curl -sS -o "$TMP" -w '%{http_code}' -X POST "$BASE_URL/api/channel-message" \
    -H "Authorization: Bearer $TAGLY_SECRET" \
    -H 'Content-Type: application/json' \
    -d "{\"channel\":\"whatsapp\",\"channel_account_id\":\"$TEST_PHONE_NUMBER_ID\",\"sender_id\":\"$DEG_SENDER\",\"message\":\"force a degraded reply\",\"message_id\":\"$DEG_MID\"}")"

  REPLY="$(jq -r '.reply // empty' "$TMP" 2>/dev/null || true)"
  EXPECTED="Sorry — I'm having trouble right now. The business owner has been notified and will get back to you shortly."

  if [ "$CODE" = "200" ] && [ "$REPLY" = "$EXPECTED" ]; then
    ok "degraded reply returns 200 with safe fallback"
  else
    bad "degraded reply (http=$CODE reply=$REPLY)" "$(cat "$TMP")"
  fi

  if [ "$have_db" = 1 ]; then
    ROWS="$(rest_get "messages?meta_message_id=eq.$DEG_MID&role=eq.assistant&select=id" | jq 'length')"
    if [ "$ROWS" = "1" ]; then
      ok "degraded reply persisted as an assistant message"
    else
      bad "degraded reply persistence (assistant rows=$ROWS)"
    fi
  fi
else
  skipped "degraded reply (RUN_DEGRADED_TEST=1 requires an invalid AI key on the server)"
fi

# ---------------------------------------------------------------------------
# FIX 4: disconnected tenant returns 404, never a token
# ---------------------------------------------------------------------------
if [ "$have_db" = 1 ]; then
  rest_patch "businesses?whatsapp_phone_number_id=eq.$TEST_PHONE_NUMBER_ID" \
    '{"whatsapp_connected":false}' >/dev/null

  CODE="$(curl -sS -o "$TMP" -w '%{http_code}' \
    -H "Authorization: Bearer $TAGLY_SECRET" \
    "$BASE_URL/api/channel-account?phone_number_id=$TEST_PHONE_NUMBER_ID")"
  if [ "$CODE" = "404" ]; then
    ok "disconnected tenant -> 404"
  else
    bad "disconnected tenant -> $CODE (expected 404)" "$(cat "$TMP")"
  fi

  rest_patch "businesses?whatsapp_phone_number_id=eq.$TEST_PHONE_NUMBER_ID" \
    '{"whatsapp_connected":true}' >/dev/null
else
  skipped "disconnected tenant (RUN_DB_TESTS=1 required)"
fi

# ---------------------------------------------------------------------------
# FIX 5: previous secret accepted during rotation
# ---------------------------------------------------------------------------
if [ "${RUN_PREVIOUS_SECRET_TEST:-0}" = "1" ] && [ -n "${TAGLY_SECRET_PREVIOUS:-}" ]; then
  # Missing fields => 400 means auth passed; 401 means it did not.
  expect_code 400 "previous TAGLY_SECRET accepted" \
    -X POST "$BASE_URL/api/channel-message" \
    -H "Authorization: Bearer $TAGLY_SECRET_PREVIOUS" \
    -H 'Content-Type: application/json' \
    -d '{"channel":"whatsapp"}'

  expect_code 400 "current TAGLY_SECRET still accepted" \
    -X POST "$BASE_URL/api/channel-message" \
    -H "Authorization: Bearer $TAGLY_SECRET" \
    -H 'Content-Type: application/json' \
    -d '{"channel":"whatsapp"}'

  if [ -n "${SERVER_LOG:-}" ] && [ -f "$SERVER_LOG" ]; then
    if grep -q "previous TAGLY_SECRET used" "$SERVER_LOG"; then
      ok "previous-secret warning logged"
    else
      bad "previous-secret warning missing from $SERVER_LOG"
    fi
  else
    skipped "previous-secret warning log (set SERVER_LOG to a file)"
  fi
else
  skipped "previous secret acceptance (RUN_PREVIOUS_SECRET_TEST=1 + TAGLY_SECRET_PREVIOUS)"
fi

# ---------------------------------------------------------------------------
# FIX 1: order idempotency (one order row for a replayed Meta message)
# ---------------------------------------------------------------------------
if [ "${RUN_AI_TEST:-0}" = "1" ] && [ "${RUN_ORDER_IDEMPOTENCY_TEST:-0}" = "1" ]; then
  if [ "$have_db" != 1 ]; then
    skipped "order idempotency (RUN_DB_TESTS=1 required)"
  else
    PRODUCT_JSON="$(rest_get "products?business_id=eq.$BUSINESS_ID&select=name&limit=1")"
    PRODUCT_NAME="$(echo "$PRODUCT_JSON" | jq -r '.[0].name // empty')"
    if [ -z "$PRODUCT_NAME" ]; then
      skipped "order idempotency (no product in test business)"
    else
      ORD_SENDER='2348777777777'
      ORD_MID="test-order-$(date +%s)"
      TEST_CUSTOMERS+=("$ORD_SENDER")
      TEST_ORDERS+=("$ORD_MID")
      BODY="$(jq -nc --arg pid "$TEST_PHONE_NUMBER_ID" --arg sid "$ORD_SENDER" --arg mid "$ORD_MID" --arg msg "Please create an order for 1 unit of $PRODUCT_NAME. I confirm." '{channel:"whatsapp",channel_account_id:$pid,sender_id:$sid,sender_name:"Order Idempotency Test",message:$msg,message_id:$mid}')"

      C1="$(curl -sS --max-time 60 -o "$TMP" -w '%{http_code}' -X POST "$BASE_URL/api/channel-message" \
        -H "Authorization: Bearer $TAGLY_SECRET" -H 'Content-Type: application/json' -d "$BODY")"
      cp "$TMP" /tmp/relay-order-first.json

      C2="$(curl -sS --max-time 60 -o "$TMP" -w '%{http_code}' -X POST "$BASE_URL/api/channel-message" \
        -H "Authorization: Bearer $TAGLY_SECRET" -H 'Content-Type: application/json' -d "$BODY")"

      ORDERS="$(rest_get "orders?business_id=eq.$BUSINESS_ID&meta_message_id=eq.$ORD_MID&select=id" | jq 'length')"

      if [ "$C1" = "200" ] && [ "$C2" = "200" ] && cmp -s /tmp/relay-order-first.json "$TMP" && [ "$ORDERS" = "1" ]; then
        ok "order idempotency (one order row, identical replay)"
      else
        bad "order idempotency (http=$C1/$C2 orders=$ORDERS)" "$(cat "$TMP")"
      fi
      rm -f /tmp/relay-order-first.json
    fi
  fi
else
  skipped "order idempotency (RUN_AI_TEST=1 + RUN_ORDER_IDEMPOTENCY_TEST=1; creates one test order)"
fi

# ---------------------------------------------------------------------------
# Baseline AI replay (optional, kept from the previous script)
# ---------------------------------------------------------------------------
if [ "${RUN_AI_TEST:-0}" = "1" ]; then
  MID="test-wamid-$(date +%s)"
  BODY="{\"channel\":\"whatsapp\",\"channel_account_id\":\"$TEST_PHONE_NUMBER_ID\",\"sender_id\":\"$TEST_SENDER_ID\",\"sender_name\":\"Relay Test\",\"message\":\"hello\",\"message_id\":\"$MID\"}"
  TEST_CUSTOMERS+=("$(echo "$TEST_SENDER_ID" | tr -cd '0-9')")

  echo "Running AI happy-path test (message_id=$MID)"
  C1="$(curl -sS --max-time 60 -o "$TMP" -w '%{http_code}' -X POST "$BASE_URL/api/channel-message" \
    -H "Authorization: Bearer $TAGLY_SECRET" -H 'Content-Type: application/json' -d "$BODY")"
  cp "$TMP" /tmp/relay-first.json
  echo "     first  -> $C1 $(cat /tmp/relay-first.json)"

  C2="$(curl -sS --max-time 60 -o "$TMP" -w '%{http_code}' -X POST "$BASE_URL/api/channel-message" \
    -H "Authorization: Bearer $TAGLY_SECRET" -H 'Content-Type: application/json' -d "$BODY")"
  echo "     replay -> $C2 $(cat "$TMP")"

  if [ "$C1" = "200" ] && [ "$C2" = "200" ] && cmp -s /tmp/relay-first.json "$TMP"; then
    ok "idempotent replay returns identical reply"
  else
    bad "idempotent replay (expected two identical 200 bodies)"
  fi
  rm -f /tmp/relay-first.json
fi

echo
echo "Passed: $pass  Failed: $fail  Skipped: $skip"
[ "$fail" -eq 0 ]
