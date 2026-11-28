const router = require("express").Router();
const authMiddleware = require("../middleware/authMiddleware");
const userController = require("../controllers/userController");
const followController = require("../controllers/followController");
const contentController = require("../controllers/contentController");
const upload = require("../middleware/uploadMiddleware");

router.get("/online", authMiddleware, userController.getOnline);
router.get("/me", authMiddleware, userController.getMe);
router.get("/search", authMiddleware, userController.searchUsers);
router.put("/profile", authMiddleware, upload.fields([
  { name: "profileImage", maxCount: 1 },
  { name: "profile_image", maxCount: 1 },
  { name: "image", maxCount: 1 },
]), userController.updateProfile);
router.put("/activity-status", authMiddleware, userController.updateActivityStatus);
router.post("/:userId/follow", authMiddleware, followController.followUser);
router.get("/:userId/reels", authMiddleware, contentController.getUserReels);
router.get("/:userId", authMiddleware, userController.getProfile);
router.get("/profile/:userId", authMiddleware, userController.getProfile);
router.get("/:userId/followers", authMiddleware, followController.getFollowers);
router.get("/:userId/following", authMiddleware, followController.getFollowing);
router.put(
  "/me",
  authMiddleware,
  upload.fields([
    { name: "profileImage", maxCount: 1 },
    { name: "profile_image", maxCount: 1 },
    { name: "profileimage", maxCount: 1 },
    { name: "image", maxCount: 1 },
    { name: "file", maxCount: 1 },
    { name: "media", maxCount: 1 },
  ]),
  userController.updateProfile,
);
router.put(
  "/:id",
  authMiddleware,
  upload.fields([
    { name: "profileImage", maxCount: 1 },
    { name: "profile_image", maxCount: 1 },
    { name: "profileimage", maxCount: 1 },
    { name: "image", maxCount: 1 },
    { name: "file", maxCount: 1 },
    { name: "media", maxCount: 1 },
  ]),
  userController.updateProfile,
);

module.exports = router;
