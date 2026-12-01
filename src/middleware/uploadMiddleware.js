const fs = require("node:fs");
const path = require("node:path");
const multer = require("multer");

const uploadsDirectory = path.resolve(process.cwd(), "uploads");
fs.mkdirSync(uploadsDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadsDirectory),
  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(
      null,
      `${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`,
    );
  },
});

const uploadOptions = {
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
};
const upload = multer(uploadOptions);
upload.chatAttachment = multer({
  ...uploadOptions,
  fileFilter: (_req, file, callback) => {
    callback(
      null,
      file.mimetype?.startsWith("image/") ||
        file.mimetype?.startsWith("video/"),
    );
  },
}).single("media");

module.exports = upload;
