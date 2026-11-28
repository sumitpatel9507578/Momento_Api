const router = require("express").Router();
const authMiddleware = require("../middleware/authMiddleware");
const noteController = require("../controllers/noteController");

router.get("/", authMiddleware, noteController.getNotes);
router.get("/user-notes", authMiddleware, noteController.getNotes);
router.get("/users/notes", authMiddleware, noteController.getNotes);
router.get("/users/me/note", authMiddleware, noteController.getNotes);

router.post("/", authMiddleware, noteController.createNote);
router.delete("/:noteId", authMiddleware, noteController.deleteNote);

module.exports = router;
