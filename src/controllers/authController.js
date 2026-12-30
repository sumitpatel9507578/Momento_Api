const bcrypt = require("bcryptjs");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const userModel = require("../models/userModel");
const userDeviceModel = require("../models/userDeviceModel");
const db = require("../config/db");
const openWaOtp = require("../services/openWaOtpService");

const DEFAULT_GOOGLE_CLIENT_IDS = [
  "76237482233-d51bgtts5m0ihjhe67parnlr9pdscdea.apps.googleusercontent.com",
];

function getAllowedGoogleClientIds() {
  const configured = String(process.env.GOOGLE_CLIENT_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return configured.length > 0 ? configured : DEFAULT_GOOGLE_CLIENT_IDS;
}

async function issueSessionTokens(user, deviceToken = null, deviceType = "android") {
  const token = jwt.sign(
    {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role || "user",
    },
    process.env.JWT_SECRET || "momento_fallback_secret",
    { expiresIn: "7d" },
  );
  const refreshToken = jwt.sign(
    { id: user.id, username: user.username, role: user.role || "user" },
    process.env.JWT_REFRESH_SECRET ||
      process.env.JWT_SECRET ||
      "momento_fallback_secret",
    { expiresIn: "30d" },
  );

  await userModel.saveAuthTokens(user.id, token, refreshToken, deviceToken);

  if (typeof deviceToken === "string" && deviceToken.trim()) {
    try {
      await userDeviceModel.saveOrUpdateDeviceToken(
        user.id,
        deviceToken.trim(),
        deviceType || "android",
      );
    } catch (deviceErr) {
      console.error("[AUTH] Failed to sync device token to user_devices:", deviceErr.message);
    }
  }

  return { token, accessToken: token, refreshToken };
}

function isUserBlocked(userRecord) {
  return (
    Number(userRecord?.is_blocked) === 1 ||
    Number(userRecord?.is_active) === 0 ||
    String(userRecord?.status || "").toLowerCase() === "blocked"
  );
}

async function register(req, res) {
  console.log(
    "[AUTH] Register request received:",
    req.body.username || req.body.email,
  );
  try {
    const { username, email, password } = req.body;
    const phone = openWaOtp.normalizePhone(req.body.phone);
    const verificationToken =
      req.body.verificationToken || req.body.phoneVerificationToken || null;
    const deviceToken = req.body.deviceToken || req.body.device_token || null;
    let assignedRole = "user";

    // Support all possible name field formats from client (fullName, full_name, name)
    const fullName =
      req.body.fullName || req.body.full_name || req.body.name || "";

    if (
      typeof username !== "string" ||
      !username.trim() ||
      typeof email !== "string" ||
      !email.trim() ||
      typeof password !== "string" ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "Required fields missing (username, email, password)",
      });
    }

    if (phone) {
      if (!verificationToken && !req.body.otp) {
        return res.status(400).json({
          success: false,
          message: "Phone OTP is required",
        });
      }
      try {
        if (verificationToken) {
          openWaOtp.verifyVerificationToken(verificationToken, phone);
        } else {
          await openWaOtp.verifyOtp(phone, req.body.otp);
        }
      } catch (error) {
        return res.status(error.status || 502).json({
          success: false,
          message: error.message,
        });
      }
    }

    if (
      req.body.registrationType === "admin" ||
      req.body.adminCode !== undefined
    ) {
      if (!process.env.ADMIN_REGISTRATION_CODE) {
        return res.status(500).json({
          success: false,
          message: "Admin registration is not configured",
        });
      }
      const crypto = require("node:crypto");
      const expected = Buffer.from(String(process.env.ADMIN_REGISTRATION_CODE));
      const supplied = Buffer.from(String(req.body.adminCode || "").trim());
      const codeMatches =
        expected.length === supplied.length &&
        crypto.timingSafeEqual(expected, supplied);
      if (!codeMatches) {
        return res.status(403).json({
          success: false,
          message: "Invalid admin registration code",
        });
      }
      assignedRole = "admin";
    }

    const normalizedEmail = email.trim();
    const normalizedUsername = username.trim();
    const existingUser = await userModel.getUserByEmail(normalizedEmail);
    if (existingUser)
      return res
        .status(400)
        .json({ success: false, message: "Email already taken" });

    const hashedPassword = await bcrypt.hash(password, 10);

    // Support all possible profile image field formats from client
    let profileImage =
      req.body.profileImage ||
      req.body.profile_image ||
      req.body.profileimage ||
      null;
    if (req.file) {
      profileImage = req.file.path;
      console.log("[AUTH] Profile image uploaded:", profileImage);
    }

    const id = await userModel.createUser(
      normalizedUsername,
      normalizedEmail,
      hashedPassword,
      fullName,
      profileImage,
      deviceToken,
      assignedRole,
      phone || null,
    );
    console.log("[AUTH] User created in DB with ID:", id);

    const user = await userModel.getUserById(id);
    const session = await issueSessionTokens(
      user,
      deviceToken,
      req.body.deviceType || req.body.device_type || "android",
    );

    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      data: { ...session, user },
    });
  } catch (error) {
    console.error("[AUTH] Register Crash:", error);

    // Handle MySQL duplicate entry gracefully
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Email or username already exists",
        error_detail: error.sqlMessage,
      });
    }

    return res.status(500).json({
      success: false,
      message: `Server Error: ${error.message}`,
      error_detail: error.code, // Catches SQL errors like ER_BAD_FIELD_ERROR
    });
  }
}

async function login(req, res) {
  try {
    const email = String(req.body.email || req.body.username || "").trim();
    const password = req.body.password;
    const deviceToken = req.body.deviceToken || req.body.device_token;

    if (!email || typeof password !== "string") {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    const userInDb =
      (await userModel.getUserByEmail(email)) ||
      (await userModel.getUserByUsername(email));

    if (!userInDb)
      return res
        .status(401)
        .json({ success: false, message: "Invalid credentials" });

    const isBlocked = isUserBlocked(userInDb);

    if (isBlocked) {
      return res.status(403).json({
        success: false,
        message:
          "Aapka account Admin dwara block kar diya gaya hai. Access Denied.",
      });
    }

    const isMatch = await bcrypt.compare(password, userInDb.password);
    if (!isMatch)
      return res
        .status(401)
        .json({ success: false, message: "Invalid credentials" });

    const user = await userModel.getUserById(userInDb.id);
    const session = await issueSessionTokens(
      user,
      deviceToken,
      req.body.deviceType || req.body.device_type || "android",
    );

    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: { ...session, user },
    });
  } catch (error) {
    console.error("[AUTH] Login Crash:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function refresh(req, res) {
  const { refreshToken } = req.body || {};
  if (typeof refreshToken !== "string" || !refreshToken) {
    return res
      .status(400)
      .json({ success: false, message: "refreshToken is required" });
  }
  try {
    const secret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;
    if (!secret) throw new Error("JWT refresh secret is not configured");
    const decoded = jwt.verify(refreshToken, secret);
    const user = await userModel.getUserById(decoded.id);
    const [rows] = await db.query(
      "SELECT refresh_token FROM users WHERE id = ?",
      [decoded.id],
    );
    if (
      !user ||
      !rows[0]?.refresh_token ||
      rows[0].refresh_token !== refreshToken
    ) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid refresh token" });
    }
    const accessToken = jwt.sign(
      {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role || "user",
      },
      process.env.JWT_SECRET || "momento_fallback_secret",
      { expiresIn: "7d" },
    );
    const rotatedRefreshToken = jwt.sign(
      { id: user.id, username: user.username, role: user.role || "user" },
      secret,
      { expiresIn: "30d" },
    );
    await userModel.saveAuthTokens(user.id, accessToken, rotatedRefreshToken);
    return res.json({
      success: true,
      message: "Token refreshed successfully",
      data: {
        token: accessToken,
        accessToken,
        refreshToken: rotatedRefreshToken,
      },
    });
  } catch (error) {
    if (
      error.name === "TokenExpiredError" ||
      error.name === "JsonWebTokenError"
    ) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid or expired refresh token" });
    }
    console.error("Refresh token error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to refresh token" });
  }
}

async function logout(req, res) {
  const { refreshToken } = req.body || {};
  if (typeof refreshToken !== "string" || !refreshToken) {
    return res
      .status(400)
      .json({ success: false, message: "refreshToken is required" });
  }
  try {
    const [result] = await db.query(
      "UPDATE users SET access_token = NULL, refresh_token = NULL WHERE id = ? AND refresh_token = ?",
      [req.user.id, refreshToken],
    );
    if (!result.affectedRows) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid refresh token" });
    }
    return res.json({ success: true, message: "Logged out successfully" });
  } catch (error) {
    console.error("Logout error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to log out" });
  }
}

async function forgotPassword(req, res) {
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  if (
    !email ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return res
      .status(400)
      .json({ success: false, message: "A valid email is required" });
  }
  const deliveryUrl = process.env.PASSWORD_RESET_WEBHOOK_URL;
  if (!deliveryUrl) {
    return res.status(503).json({
      success: false,
      message: "Password reset delivery is not configured",
    });
  }
  let parsedDeliveryUrl;
  try {
    parsedDeliveryUrl = new URL(deliveryUrl);
  } catch {
    return res.status(500).json({
      success: false,
      message: "Password reset delivery is misconfigured",
    });
  }
  if (
    process.env.NODE_ENV === "production" &&
    parsedDeliveryUrl.protocol !== "https:"
  ) {
    return res.status(500).json({
      success: false,
      message: "Password reset delivery must use HTTPS",
    });
  }
  try {
    const user = await userModel.getUserByEmail(email);
    if (user) {
      await db.query("DELETE FROM password_reset_tokens WHERE user_id = ?", [
        user.id,
      ]);
      const resetToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto
        .createHash("sha256")
        .update(resetToken)
        .digest("hex");
      await db.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
        [user.id, tokenHash],
      );
      try {
        const response = await fetch(parsedDeliveryUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(process.env.PASSWORD_RESET_WEBHOOK_SECRET
              ? {
                  Authorization: `Bearer ${process.env.PASSWORD_RESET_WEBHOOK_SECRET}`,
                }
              : {}),
          },
          body: JSON.stringify({ email, resetToken, expiresInMinutes: 60 }),
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) {
          throw new Error(`Reset delivery returned HTTP ${response.status}`);
        }
      } catch (error) {
        await db.query(
          "DELETE FROM password_reset_tokens WHERE user_id = ? AND token_hash = ?",
          [user.id, tokenHash],
        );
        throw error;
      }
    }
    return res.json({
      success: true,
      message:
        "If an account exists for this email, password reset instructions will be sent.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    return res
      .status(502)
      .json({ success: false, message: "Password reset delivery failed" });
  }
}

async function resetPassword(req, res) {
  const { token, password } = req.body || {};
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
    return res
      .status(400)
      .json({ success: false, message: "A valid reset token is required" });
  }
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128
  ) {
    return res.status(400).json({
      success: false,
      message: "Password must be between 8 and 128 characters",
    });
  }
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  let connection;
  let transactionStarted = false;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.query(
      `SELECT id, user_id FROM password_reset_tokens
       WHERE token_hash = ? AND expires_at > NOW() FOR UPDATE`,
      [tokenHash],
    );
    if (!rows.length) {
      await connection.rollback();
      return res
        .status(400)
        .json({ success: false, message: "Reset token is invalid or expired" });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    await connection.query(
      "UPDATE users SET password = ?, access_token = NULL, refresh_token = NULL WHERE id = ?",
      [passwordHash, rows[0].user_id],
    );
    await connection.query(
      "DELETE FROM password_reset_tokens WHERE user_id = ?",
      [rows[0].user_id],
    );
    await connection.commit();
    return res.json({ success: true, message: "Password reset successfully" });
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    console.error("Reset password error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to reset password" });
  } finally {
    connection?.release();
  }
}

async function sendPhoneOtp(req, res) {
  const phone = req.body?.phone;
  try {
    const result = await openWaOtp.sendOtp(phone);
    return res.json({
      success: true,
      message: result.message || "OTP sent successfully",
      data: {
        phone: openWaOtp.normalizePhone(phone),
        expiresIn: result.expiresIn,
        messageId: result.messageId || null,
      },
    });
  } catch (error) {
    console.error("Send phone OTP error:", error.message);
    if (error.retryAfter !== undefined) {
      res.set("Retry-After", String(error.retryAfter));
    }
    return res.status(error.status || 502).json({
      success: false,
      message: error.message,
      ...(error.retryAfter !== undefined ? { retryAfter: error.retryAfter } : {}),
    });
  }
}

async function verifyPhoneOtp(req, res) {
  const phone = openWaOtp.normalizePhone(req.body?.phone);
  try {
    await openWaOtp.verifyOtp(phone, req.body?.otp);
    const verificationToken = openWaOtp.issueVerificationToken(phone);
    return res.json({
      success: true,
      message: "Phone OTP verified successfully",
      data: {
        verified: true,
        phone,
        ...(verificationToken ? { verificationToken } : {}),
      },
    });
  } catch (error) {
    console.error("Verify phone OTP error:", error.message);
    return res.status(error.status || 502).json({
      success: false,
      message: error.message,
      ...(error.attemptsLeft !== undefined
        ? { attemptsLeft: error.attemptsLeft }
        : {}),
    });
  }
}

async function getPhoneOtpStatus(_req, res) {
  const health = await openWaOtp.checkGatewayHealth();
  return res.status(health.reachable ? 200 : 503).json({
    success: health.reachable && health.whatsappReady,
    data: health,
  });
}

async function forgotPasswordPhone(req, res) {
  const phone = openWaOtp.normalizePhone(req.body?.phone);
  let user = null;
  try {
    user = phone ? await userModel.getUserByPhone(phone) : null;
  } catch (dbError) {
    console.error("Forgot password phone DB error:", dbError.code || dbError.message);
    return res.status(500).json({
      success: false,
      message:
        dbError.code === "ER_BAD_FIELD_ERROR"
          ? "Phone column missing in users table. Run migrations/add-phone-otp-support.sql."
          : "Failed to look up phone account",
    });
  }
  try {
    if (user) {
      await openWaOtp.sendOtp(phone);
    }
    return res.json({
      success: true,
      message:
        "If an account exists for this phone number, password reset OTP will be sent.",
    });
  } catch (error) {
    console.error("Forgot password phone error:", error.message);
    if (error.retryAfter !== undefined) {
      res.set("Retry-After", String(error.retryAfter));
    }
    return res.status(error.status || 502).json({
      success: false,
      message: error.message || "Password reset OTP delivery failed",
      ...(error.retryAfter !== undefined ? { retryAfter: error.retryAfter } : {}),
    });
  }
}

async function resetPasswordPhone(req, res) {
  const phone = openWaOtp.normalizePhone(req.body?.phone);
  const password = req.body?.password;
  const verificationToken =
    req.body?.verificationToken || req.body?.phoneVerificationToken || null;

  if (
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128
  ) {
    return res.status(400).json({
      success: false,
      message: "Password must be between 8 and 128 characters",
    });
  }

  try {
    if (verificationToken) {
      openWaOtp.verifyVerificationToken(verificationToken, phone);
    } else {
      await openWaOtp.verifyOtp(phone, req.body?.otp);
    }
    const user = await userModel.getUserByPhone(phone);
    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Phone number is invalid or no account exists",
      });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    await db.query(
      "UPDATE users SET password = ?, access_token = NULL, refresh_token = NULL WHERE id = ?",
      [passwordHash, user.id],
    );
    return res.json({
      success: true,
      message: "Password reset successfully",
    });
  } catch (error) {
    console.error("Reset password phone error:", error.message);
    return res.status(error.status || 502).json({
      success: false,
      message: error.message,
    });
  }
}

async function googleAuth(req, res) {
  const idToken =
    typeof req.body?.idToken === "string"
      ? req.body.idToken.trim()
      : typeof req.body?.id_token === "string"
        ? req.body.id_token.trim()
        : "";
  const deviceToken = req.body?.deviceToken || req.body?.device_token || null;
  const deviceType = req.body?.deviceType || req.body?.device_type || "android";

  if (!idToken) {
    return res.status(400).json({
      success: false,
      message: "Google ID token is required",
    });
  }

  try {
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
    );
    if (!verifyRes.ok) {
      return res.status(401).json({
        success: false,
        message: "Invalid Google ID token",
      });
    }

    const googleProfile = await verifyRes.json();
    const allowedClientIds = getAllowedGoogleClientIds();
    const audMatches = allowedClientIds.includes(String(googleProfile.aud || ""));
    const emailVerified =
      googleProfile.email_verified === true ||
      googleProfile.email_verified === "true";

    if (!audMatches) {
      return res.status(401).json({
        success: false,
        message: "Google token audience mismatch",
      });
    }
    if (!emailVerified || !googleProfile.email) {
      return res.status(401).json({
        success: false,
        message: "Google account email is not verified",
      });
    }

    const email = String(googleProfile.email).trim().toLowerCase();
    const fullName =
      String(req.body?.name || googleProfile.name || "Google User").trim();
    const photoUrl =
      String(req.body?.photoUrl || googleProfile.picture || "").trim() || null;

    let userInDb = await userModel.getUserByEmail(email);
    let isNewUser = false;

    if (userInDb) {
      if (isUserBlocked(userInDb)) {
        return res.status(403).json({
          success: false,
          message:
            "Aapka account Admin dwara block kar diya gaya hai. Access Denied.",
        });
      }
    } else {
      isNewUser = true;
      let baseUsername = email
        .split("@")[0]
        .replace(/[^a-zA-Z0-9_]/g, "")
        .toLowerCase();
      if (baseUsername.length < 3) baseUsername = `user_${Date.now() % 100000}`;

      let candidateUsername = baseUsername;
      const existingUsername = await userModel.getUserByUsername(candidateUsername);
      if (existingUsername) {
        candidateUsername = `${baseUsername}_${Math.floor(1000 + Math.random() * 9000)}`;
      }

      const randomPasswordHash = await bcrypt.hash(
        crypto.randomBytes(32).toString("hex"),
        10,
      );

      const newUserId = await userModel.createUser(
        candidateUsername,
        email,
        randomPasswordHash,
        fullName,
        photoUrl,
        deviceToken,
        "user",
        null,
      );
      userInDb = { id: newUserId };
    }

    const user = await userModel.getUserById(userInDb.id);
    const session = await issueSessionTokens(user, deviceToken, deviceType);

    return res.status(isNewUser ? 201 : 200).json({
      success: true,
      message: isNewUser
        ? "Account created via Google!"
        : "Logged in with Google!",
      data: { ...session, user, isNewUser },
    });
  } catch (error) {
    console.error("[AUTH] Google auth error:", error);
    return res.status(500).json({
      success: false,
      message: "Google Sign-In failed on server",
    });
  }
}

module.exports = {
  register,
  login,
  googleAuth,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
  sendPhoneOtp,
  verifyPhoneOtp,
  getPhoneOtpStatus,
  forgotPasswordPhone,
  resetPasswordPhone,
};
