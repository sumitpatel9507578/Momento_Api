const router = require("express").Router();
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const adminController = require("../controllers/adminController");

router.get(
  "/admin/stats",
  authMiddleware,
  adminMiddleware,
  adminController.getDashboardStats,
);

router.put(
  "/admin/users/:id/block",
  authMiddleware,
  adminMiddleware,
  adminController.toggleBlockUser,
);
router.post(
  "/admin/users/:id/block",
  authMiddleware,
  adminMiddleware,
  adminController.toggleBlockUser,
);
router.put(
  "/admin/users/:id/unblock",
  authMiddleware,
  adminMiddleware,
  (req, res) => {
    req.body = { ...(req.body || {}), isBlocked: false };
    return adminController.toggleBlockUser(req, res);
  },
);
router.post(
  "/admin/users/:id/unblock",
  authMiddleware,
  adminMiddleware,
  (req, res) => {
    req.body = { ...(req.body || {}), isBlocked: false };
    return adminController.toggleBlockUser(req, res);
  },
);
router.put(
  "/admin/users/:id/verify",
  authMiddleware,
  adminMiddleware,
  adminController.toggleVerification,
);
router.delete(
  "/admin/users/:id",
  authMiddleware,
  adminMiddleware,
  adminController.deleteUser,
);

router.delete(
  "/admin/posts/:id",
  authMiddleware,
  adminMiddleware,
  adminController.deletePost,
);
router.delete(
  "/admin/reels/:id",
  authMiddleware,
  adminMiddleware,
  adminController.deleteReel,
);

module.exports = router;
