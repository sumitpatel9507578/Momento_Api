process.env.DB_HOST = process.env.DB_HOST || "127.0.0.1";
process.env.DB_USER = process.env.DB_USER || "test";
process.env.DB_NAME = process.env.DB_NAME || "momento_test";
process.env.JWT_SECRET = "test-only-jwt-secret";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const openWaOtp = require("../src/services/openWaOtpService");

test("OpenWA OTP service sends and verifies a normalized phone", async (t) => {
  const originalFetch = global.fetch;
  const calls = [];
  process.env.OPENWA_BASE_URL = "https://otp.example.com";
  process.env.OPENWA_APP_SLUG = "momento";
  process.env.OPENWA_API_KEY = "wa_live_test_key";

  global.fetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, verified: true }),
    };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await openWaOtp.sendOtp("9876543210");
  await openWaOtp.verifyOtp("9876543210", "482915");

  assert.equal(calls[0].url, "https://otp.example.com/api/v1/apps/momento/send-otp");
  assert.equal(calls[0].options.headers["x-api-key"], "wa_live_test_key");
  assert.equal(JSON.parse(calls[0].options.body).phone, "919876543210");
  assert.equal(calls[1].url, "https://otp.example.com/api/v1/apps/momento/verify-otp");
  assert.equal(JSON.parse(calls[1].options.body).otp, "482915");
});

test("OpenWA OTP service rejects invalid phones and OTPs", async () => {
  await assert.rejects(
    () => openWaOtp.sendOtp("123"),
    (error) => error.status === 400,
  );
  await assert.rejects(
    () => openWaOtp.verifyOtp("9876543210", "12ab"),
    (error) => error.status === 400,
  );
});
