/// <reference path="../pb_data/types.d.ts" />

// #14: stop the sign-in form being used to flood inboxes, create accounts in bulk or guess codes.
//
// - A code can be sent to one inbox at most once every 50 s and 6 times an hour (spellings that
//   reach the same inbox, like name+1@ or Gmail dots, count together)
// - One network address can ask for 30 codes, try 60 codes and create 10 accounts per 10 minutes
// - After 5 wrong codes, that code is deleted and a new one has to be requested
// - When a code is asked for an email with no account, the account is created here, so the
//   users collection's create rule can be set to superusers only (see pocketbase/README.md)
// Over a limit, PocketBase answers 429, which the storefront shows as "too many attempts".
// The dashboard and anything signed in as a superuser are never limited.

// The users collection can be reached by its name in any capitals or by its id, so the path
// is matched loosely and the collection looked up
routerUse((e) => {
  if (e.request.method !== "POST") return e.next();
  const match = /^\/api\/collections\/([^/]+)\/(request-otp|auth-with-otp)\/?$/.exec(e.request.url.path);
  if (!match) return e.next();

  const lib = require(`${__hooks}/hotmix_lib.js`);
  let isUsers = false;
  try {
    const target = $app.findCollectionByNameOrId(decodeURIComponent(match[1]));
    isUsers = target.id === $app.findCollectionByNameOrId(lib.USERS).id;
  } catch {}
  if (!isUsers || lib.isStaffRequest(e)) return e.next();

  const ip = lib.clientIp(e);
  const ipKey = lib.ipKey(ip);
  const limitIp = !lib.isPrivateIp(ip);
  const tenMinutes = 10 * 60 * 1000;
  const body = e.requestInfo().body || {};

  if (match[2] === "request-otp") {
    const email = lib.normalizeEmail(body.email);
    // PocketBase answers a missing or malformed email itself; nothing is stored for it
    if (!lib.looksLikeEmail(email)) return e.next();
    const now = Date.now();
    if (limitIp && !lib.tryHit("otp_ip:" + ipKey, lib.OTP_IP_MAX_PER_10_MIN, tenMinutes, now)) throw lib.tooMany();
    const emailKey = "otp_email:" + $security.sha256(lib.mailboxKey(email));
    // Checked and recorded in one step; a refused request doesn't extend the wait
    if (!lib.tryHit(emailKey, lib.OTP_EMAIL_MAX_PER_HOUR, 60 * 60 * 1000, now, lib.OTP_EMAIL_MIN_GAP_SECONDS * 1000)) {
      if (limitIp) lib.undoHit("otp_ip:" + ipKey, now);
      throw lib.tooMany("A code was sent to this email a moment ago. Please wait before asking for another.");
    }
    lib.ensureCustomerAccount(body.email);
    return e.next();
  }

  // auth-with-otp
  if (limitIp) lib.hit("otp_check_ip:" + ipKey, lib.OTP_CHECKS_IP_MAX_PER_10_MIN, tenMinutes);
  const otpId = String(body.otpId || "");
  let otp = null;
  try {
    otp = otpId ? $app.findRecordById("_otps", otpId) : null;
  } catch {}
  // No such code: PocketBase refuses it, and nothing is stored for a made-up id
  if (!otp) return e.next();

  const key = "otp_fail:" + otpId;
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  // Counted before checking, so guesses sent at the same moment can't all get through
  if (!lib.tryHit(key, lib.OTP_MAX_WRONG_CODES, day, now)) {
    try {
      $app.delete(otp);
    } catch {}
    throw lib.tooMany("Too many wrong codes. Please ask for a new one.");
  }
  try {
    e.next();
  } catch (err) {
    if (lib.recentHits(key, day, Date.now()).length >= lib.OTP_MAX_WRONG_CODES) {
      try {
        $app.delete($app.findRecordById("_otps", otpId));
      } catch {}
    }
    throw err;
  }
  // The right code: this try doesn't count
  lib.undoHit(key, now);
});

// Accounts made through the sign-up form, counted per network address. A record hook, so it
// applies however the collection is written in the address.
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/hotmix_lib.js`);
  if (lib.isStaffRequest(e)) return e.next();
  const ip = lib.clientIp(e);
  if (lib.isPrivateIp(ip)) return e.next();
  const key = "signup_ip:" + lib.ipKey(ip);
  const tenMinutes = 10 * 60 * 1000;
  if (lib.recentHits(key, tenMinutes, Date.now()).length >= lib.SIGNUPS_IP_MAX_PER_10_MIN) throw lib.tooMany();
  e.next();
  // Only accounts actually created count, so a refused or duplicate sign-up costs nothing
  lib.tryHit(key, Number.MAX_SAFE_INTEGER, tenMinutes);
}, require(`${__hooks}/hotmix_lib.js`).USERS);

// Forget old counters every 15 minutes
cronAdd("hotmix_prune_rate_limits", "*/15 * * * *", () => {
  require(`${__hooks}/hotmix_lib.js`).pruneCounters();
});
