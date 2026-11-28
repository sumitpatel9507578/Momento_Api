const router = require("express").Router();
const authMiddleware = require("../middleware/authMiddleware");
const postController = require("../controllers/postController");
const upload = require("../middleware/uploadMiddleware");

router.get("/", authMiddleware, postController.getFeed);
router.get("/user/:userId", authMiddleware, postController.getUserPosts);
router.get("/:postId", authMiddleware, postController.getPost);
router.get("/:postId/comments", authMiddleware, postController.getComments);
router.post("/:postId/like", authMiddleware, postController.likePost);
router.post(
  "/",
  authMiddleware,
  upload.fields([
    { name: "media", maxCount: 1 },
    { name: "file", maxCount: 1 },
    { name: "image", maxCount: 1 },
  ]),
  postController.createPost,
  (error, req, res, next) => {
    console.error("Post upload error:", error);
    const statusCode =
      error.code === "LIMIT_FILE_SIZE"
        ? 413
        : error.name === "MulterError"
          ? 400
          : 500;
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Uploaded file is too large. Maximum size is 100MB."
        : error.name === "MulterError"
          ? error.message
          : `Failed to upload post media: ${error.message || error}`;
    return res.status(statusCode).json({
      success: false,
      message,
    });
  },
);
router.post("/:postId/comments", authMiddleware, postController.createComment);
router.put("/:postId", authMiddleware, postController.updatePost);
router.delete("/:postId", authMiddleware, postController.deletePost);

module.exports = router;
