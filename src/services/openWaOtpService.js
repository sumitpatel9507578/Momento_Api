function getConfig() {
  const baseUrl = String(process.env.OPENWA_BASE_URL || "").replace(/\/+$/, "");
  const appSlug = String(process.env.OPENWA_APP_SLUG || "").trim();
  const apiKey = String(process.env.OPENWA_API_KEY || "").trim();

  if (!baseUrl || !appSlug || !apiKey) {
    const error = new Error(
      "WhatsApp OTP is not configured. Set OPENWA_BASE_URL, OPENWA_APP_SLUG and OPENWA_API_KEY.",
    );
    error.status = 503;
    throw error;
  }

  return { baseUrl, appSlug, apiKey };
}

function normalizePhone(rawPhone) {
  if (typeof rawPhone !== "string") return "";
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

async function requestOtp(action, phone, otp) {
  const { baseUrl, appSlug, apiKey } = getConfig();
  const endpoint = action === "verify" ? "verify-otp" : "send-otp";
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
        signal: AbortSignal.timeout(
          Number(process.env.OPENWA_REQUEST_TIMEOUT_MS) || 15000,
        ),
      },
    );
  } catch (error) {
    const gatewayError = new Error("WhatsApp OTP gateway is unavailable");
    gatewayError.status = 502;
    gatewayError.cause = error;
    throw gatewayError;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    const gatewayError = new Error(
      data.error || "WhatsApp OTP request failed",
    );
    gatewayError.status =
      response.status >= 400 && response.status < 600 ? response.status : 502;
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
  const otp = String(rawOtp || "").replace(/\s+/g, "");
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

module.exports = {
  normalizePhone,
  sendOtp,
  verifyOtp,
};
