const router = require("express").Router();

const c = require("../controllers/authController");
const upload = require("../middleware/uploadMiddleware");
const authMiddleware = require("../middleware/authMiddleware");
const sensitiveRateLimit = require("../middleware/sensitiveRateLimit");

router.post("/register", upload.single("profileImage"), c.register);
router.post("/login", c.login);
router.post("/google", c.googleAuth);
router.post("/refresh", c.refresh);
router.post("/logout", authMiddleware, c.logout);
router.post("/forgot-password", c.forgotPassword);
router.post("/reset-password", c.resetPassword);
router.get("/otp/status", c.getPhoneOtpStatus);
router.post("/otp/send", sensitiveRateLimit(15 * 60 * 1000, 10), c.sendPhoneOtp);
router.post("/otp/verify", sensitiveRateLimit(15 * 60 * 1000, 20), c.verifyPhoneOtp);
router.post("/forgot-password-phone", sensitiveRateLimit(15 * 60 * 1000, 10), c.forgotPasswordPhone);
router.post("/reset-password-phone", sensitiveRateLimit(15 * 60 * 1000, 20), c.resetPasswordPhone);

module.exports = router;
