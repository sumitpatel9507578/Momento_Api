process.env.DB_HOST = process.env.DB_HOST || "127.0.0.1";
process.env.DB_USER = process.env.DB_USER || "test";
process.env.DB_NAME = process.env.DB_NAME || "momento_test";
process.env.JWT_SECRET = "test-only-jwt-secret";
process.env.PORT = "3000";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const openWaOtp = require("../src/services/openWaOtpService");
const authController = require("../src/controllers/authController");
const userModel = require("../src/models/userModel");

test("OpenWA OTP service sends and verifies a normalized phone (string & number)", async (t) => {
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
      text: async () => JSON.stringify({ ok: true, verified: true, expiresIn: 300 }),
    };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await openWaOtp.sendOtp("9876543210");
  await openWaOtp.verifyOtp(9876543210, 482915);

  assert.equal(calls[0].url, "https://otp.example.com/api/v1/apps/momento/send-otp");
  assert.equal(calls[0].options.headers["x-api-key"], "wa_live_test_key");
  assert.equal(JSON.parse(calls[0].options.body).phone, "919876543210");
  assert.equal(calls[1].url, "https://otp.example.com/api/v1/apps/momento/verify-otp");
  assert.equal(JSON.parse(calls[1].options.body).phone, "919876543210");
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

test("OpenWA OTP service catches placeholder API key and self-referencing port", async () => {
  process.env.OPENWA_BASE_URL = "http://127.0.0.1:4000";
  process.env.OPENWA_APP_SLUG = "momento";
  process.env.OPENWA_API_KEY = "wa_live_replace_with_the_server_side_key";

  await assert.rejects(
    () => openWaOtp.sendOtp("9876543210"),
    (error) => error.status === 503 && /placeholder/i.test(error.message),
  );

  process.env.OPENWA_BASE_URL = "http://127.0.0.1:3000";
  process.env.OPENWA_API_KEY = "wa_live_real_key_123456";

  await assert.rejects(
    () => openWaOtp.sendOtp("9876543210"),
    (error) => error.status === 503 && /same port/i.test(error.message),
  );
});

test("OpenWA OTP service reports non-JSON error responses and retryAfter", async (t) => {
  const originalFetch = global.fetch;
  process.env.OPENWA_BASE_URL = "http://127.0.0.1:4000";
  process.env.OPENWA_APP_SLUG = "momento";
  process.env.OPENWA_API_KEY = "wa_live_real_key_123456";

  global.fetch = async () => ({
    ok: false,
    status: 404,
    text: async () => "<!DOCTYPE html><html>Not Found</html>",
  });
  t.after(() => {
    global.fetch = originalFetch;
  });

  await assert.rejects(
    () => openWaOtp.sendOtp("9876543210"),
    (error) => error.status === 404 && /non-JSON/i.test(error.message),
  );

  global.fetch = async () => ({
    ok: false,
    status: 429,
    text: async () =>
      JSON.stringify({ ok: false, error: "Wait 45s", retryAfter: 45 }),
  });

  await assert.rejects(
    () => openWaOtp.sendOtp("9876543210"),
    (error) => error.status === 429 && error.retryAfter === 45,
  );
});

test("two-step OTP verify issues token usable by register without re-consuming OTP", async (t) => {
  const originalFetch = global.fetch;
  const origGetByEmail = userModel.getUserByEmail;
  const origCreateUser = userModel.createUser;
  const origGetById = userModel.getUserById;
  let verifyCalls = 0;

  process.env.OPENWA_BASE_URL = "http://127.0.0.1:4000";
  process.env.OPENWA_APP_SLUG = "momento";
  process.env.OPENWA_API_KEY = "wa_live_real_key_123456";

  global.fetch = async () => {
    verifyCalls += 1;
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ ok: true, verified: true }),
    };
  };
  userModel.getUserByEmail = async () => null;
  userModel.createUser = async () => 77;
  userModel.getUserById = async () => ({
    id: 77,
    username: "otpuser",
    email: "otp@example.com",
    phone: "919876543210",
    role: "user",
  });

  t.after(() => {
    global.fetch = originalFetch;
    userModel.getUserByEmail = origGetByEmail;
    userModel.createUser = origCreateUser;
    userModel.getUserById = origGetById;
  });

  const makeRes = () => ({
    statusCode: 200,
    headers: {},
    set(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  });

  const verifyRes = makeRes();
  await authController.verifyPhoneOtp(
    { body: { phone: "9876543210", otp: "482915" } },
    verifyRes,
  );
  assert.equal(verifyRes.statusCode, 200);
  assert.ok(verifyRes.payload.data.verificationToken);
  assert.equal(verifyCalls, 1);

  // Register using verificationToken -> must NOT call OpenWA verify-otp a second time
  const registerRes = makeRes();
  await authController.register(
    {
      body: {
        username: "otpuser",
        email: "otp@example.com",
        password: "strongpassword123",
        phone: "9876543210",
        verificationToken: verifyRes.payload.data.verificationToken,
      },
    },
    registerRes,
  );
  assert.equal(registerRes.statusCode, 201);
  assert.equal(verifyCalls, 1);

  // Mismatched phone with same verificationToken must be rejected
  const badRes = makeRes();
  await authController.register(
    {
      body: {
        username: "otpuser2",
        email: "otp2@example.com",
        password: "strongpassword123",
        phone: "9111111111",
        verificationToken: verifyRes.payload.data.verificationToken,
      },
    },
    badRes,
  );
  assert.equal(badRes.statusCode, 400);
});
