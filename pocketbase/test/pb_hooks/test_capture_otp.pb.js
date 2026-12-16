// TEST ONLY: keep login codes instead of emailing them, so the test can use the right code
onMailerRecordOTPSend((e) => {
  $app.store().set("test_otp:" + e.meta.otpId, String(e.meta.password));
  // no e.next(): nothing is sent
});

routerAdd("GET", "/test/otp/{id}", (e) => {
  const code = $app.store().get("test_otp:" + e.request.pathValue("id"));
  return e.json(200, { code: code || "" });
});

routerAdd("GET", "/test/store-count/{prefix}", (e) => {
  const prefix = "hotmix_rl:" + e.request.pathValue("prefix");
  const all = $app.store().getAll();
  let count = 0;
  for (const k in all) if (String(k).indexOf(prefix) === 0) count++;
  return e.json(200, { count: count });
});
