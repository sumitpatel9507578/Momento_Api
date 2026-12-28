const jwt = require("jsonwebtoken");

function isPlaceholderApiKey(apiKey) {
  return (
    !apiKey ||
    /^wa_live_replace/i.test(apiKey) ||
    apiKey === "wa_live_YOUR_KEY"
  );
}

function isSelfReferencingUrl(baseUrl) {
  try {
    const parsed = new URL(baseUrl);
    const isLocalHost =
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "::1" ||
      parsed.hostname === "[::1]";
    if (!isLocalHost) return false;
    const targetPort =
      parsed.port || (parsed.protocol === "https:" ? "443" : "80");
    const appPort = String(process.env.PORT || 3500);
    return targetPort === appPort;
  } catch {
    return false;
  }
}

function getConfig() {
  const baseUrl = String(process.env.OPENWA_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const appSlug = String(process.env.OPENWA_APP_SLUG || "").trim();
  const apiKey = String(process.env.OPENWA_API_KEY || "").trim();

  if (!baseUrl || !appSlug || !apiKey) {
    const error = new Error(
      "WhatsApp OTP is not configured. Set OPENWA_BASE_URL, OPENWA_APP_SLUG and OPENWA_API_KEY.",
    );
    error.status = 503;
    throw error;
  }

  if (isPlaceholderApiKey(apiKey)) {
    const error = new Error(
      "WhatsApp OTP API key is still a placeholder. Create an app in OpenWA-OTP and set the real wa_live_... key in OPENWA_API_KEY.",
    );
    error.status = 503;
    throw error;
  }

  if (isSelfReferencingUrl(baseUrl)) {
    const error = new Error(
      `OPENWA_BASE_URL (${baseUrl}) points to the same port as MomentoApi (PORT=${process.env.PORT || 3500}). Run OpenWA-OTP on a separate port (e.g. 4000) and update OPENWA_BASE_URL.`,
    );
    error.status = 503;
    throw error;
  }

  return { baseUrl, appSlug, apiKey };
}

function normalizePhone(rawPhone) {
  if (typeof rawPhone === "number" && Number.isFinite(rawPhone)) {
    rawPhone = String(Math.trunc(rawPhone));
  }
  if (typeof rawPhone !== "string") return "";
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function normalizeOtp(rawOtp) {
  if (typeof rawOtp === "number" && Number.isFinite(rawOtp)) {
    rawOtp = String(Math.trunc(rawOtp));
  }
  return String(rawOtp || "").replace(/\s+/g, "");
}

function getVerificationSecret() {
  return process.env.OTP_VERIFICATION_SECRET || process.env.JWT_SECRET || "";
}

function issueVerificationToken(rawPhone) {
  const phone = normalizePhone(rawPhone);
  const secret = getVerificationSecret();
  if (!secret || !phone) return null;
  return jwt.sign(
    { phone, purpose: "phone_otp_verified" },
    secret,
    { expiresIn: "10m" },
  );
}

function verifyVerificationToken(token, rawPhone) {
  const phone = normalizePhone(rawPhone);
  const secret = getVerificationSecret();
  if (!secret) {
    const error = new Error("OTP verification token secret is not configured");
    error.status = 500;
    throw error;
  }
  if (typeof token !== "string" || !token.trim()) {
    const error = new Error("A valid phone verification token is required");
    error.status = 400;
    throw error;
  }
  let claims;
  try {
    claims = jwt.verify(token.trim(), secret);
  } catch {
    const error = new Error(
      "Phone verification token is invalid or expired. Verify OTP again.",
    );
    error.status = 400;
    throw error;
  }
  if (claims.purpose !== "phone_otp_verified" || claims.phone !== phone) {
    const error = new Error(
      "Phone verification token does not match this phone number.",
    );
    error.status = 400;
    throw error;
  }
  return { ok: true, verified: true, phone };
}

async function requestOtp(action, phone, otp) {
  const { baseUrl, appSlug, apiKey } = getConfig();
  const endpoint = action === "verify" ? "verify-otp" : "send-otp";
  const timeoutMs = Number(process.env.OPENWA_REQUEST_TIMEOUT_MS) || 30000;
  let response;

  try {
    response = await fetch(
      `${baseUrl}/api/v1/apps/${encodeURIComponent(appSlug)}/${endpoint}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({
          phone,
          ...(action === "verify" ? { otp: String(otp || "") } : {}),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
  } catch (error) {
    const isTimeout =
      error?.name === "TimeoutError" || error?.name === "AbortError";
    const gatewayError = new Error(
      isTimeout
        ? `WhatsApp OTP gateway timed out after ${timeoutMs}ms`
        : `WhatsApp OTP gateway is unavailable at ${baseUrl}. Make sure OpenWA-OTP is running.`,
    );
    gatewayError.status = isTimeout ? 504 : 502;
    gatewayError.cause = error;
    throw gatewayError;
  }

  const rawText = await response.text().catch(() => "");
  let data = {};
  let isJson = false;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
      isJson = true;
    } catch {
      isJson = false;
    }
  }

  if (!isJson && !response.ok) {
    const gatewayError = new Error(
      `WhatsApp OTP gateway returned a non-JSON response (HTTP ${response.status}). Check OPENWA_BASE_URL and OPENWA_APP_SLUG.`,
    );
    gatewayError.status =
      response.status >= 400 && response.status < 600 ? response.status : 502;
    throw gatewayError;
  }

  if (!response.ok || data.ok === false) {
    const gatewayError = new Error(
      data.error || "WhatsApp OTP request failed",
    );
    gatewayError.status =
      response.status >= 400 && response.status < 600 ? response.status : 502;
    if (data.retryAfter !== undefined) {
      gatewayError.retryAfter = data.retryAfter;
    }
    if (data.attemptsLeft !== undefined) {
      gatewayError.attemptsLeft = data.attemptsLeft;
    }
    throw gatewayError;
  }

  return data;
}

async function sendOtp(rawPhone) {
  const phone = normalizePhone(rawPhone);
  if (phone.length < 10 || phone.length > 15) {
    const error = new Error("A valid phone number is required");
    error.status = 400;
    throw error;
  }
  return requestOtp("send", phone);
}

async function verifyOtp(rawPhone, rawOtp) {
  const phone = normalizePhone(rawPhone);
  const otp = normalizeOtp(rawOtp);
  if (phone.length < 10 || phone.length > 15) {
    const error = new Error("A valid phone number is required");
    error.status = 400;
    throw error;
  }
  if (!/^\d{4}$|^\d{6}$/.test(otp)) {
    const error = new Error("A valid 4 or 6 digit OTP is required");
    error.status = 400;
    throw error;
  }
  return requestOtp("verify", phone, otp);
}

async function checkGatewayHealth() {
  let config;
  try {
    config = getConfig();
  } catch (error) {
    return {
      configured: false,
      reachable: false,
      whatsappReady: false,
      error: error.message,
    };
  }

  try {
    const response = await fetch(`${config.baseUrl}/health`, {
      signal: AbortSignal.timeout(5000),
    });
    const data = await response.json().catch(() => ({}));
    return {
      configured: true,
      reachable: response.ok && data.service === "openwa-otp",
      baseUrl: config.baseUrl,
      appSlug: config.appSlug,
      provider: data.provider || null,
      whatsappReady: Boolean(data.whatsappReady),
      activeSenders: Number(data.activeSenders || 0),
      totalSenders: Number(data.totalSenders || 0),
      status: data.status || (response.ok ? "unknown" : `http_${response.status}`),
      ...(data.service !== "openwa-otp"
        ? {
            error: `Service at ${config.baseUrl} is not OpenWA-OTP`,
          }
        : {}),
    };
  } catch (error) {
    return {
      configured: true,
      reachable: false,
      baseUrl: config.baseUrl,
      appSlug: config.appSlug,
      whatsappReady: false,
      error: `Cannot reach OpenWA-OTP at ${config.baseUrl}: ${error.message}`,
    };
  }
}

module.exports = {
  normalizePhone,
  normalizeOtp,
  sendOtp,
  verifyOtp,
  issueVerificationToken,
  verifyVerificationToken,
  checkGatewayHealth,
};
