const router = require("express").Router();
const authMiddleware = require("../middleware/authMiddleware");
const notificationController = require("../controllers/notificationController");

router.get("/", authMiddleware, notificationController.getNotifications);
router.put("/:id/read", authMiddleware, notificationController.markRead);
router.patch("/:id/read", authMiddleware, notificationController.markRead);
router.patch("/read-all", authMiddleware, notificationController.markAllRead);
router.post("/device-token", authMiddleware, notificationController.registerDevice);
router.delete("/device-token", authMiddleware, notificationController.deactivateDevice);
router.post("/test", authMiddleware, notificationController.sendTestNotification);

module.exports = router;
