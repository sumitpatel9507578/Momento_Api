const db = require("../config/db");

async function ensureTable() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS notes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        note_text TEXT NOT NULL,
        music_track JSON DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_notes_user_created (user_id, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  } catch (err) {
    console.error("Notes table creation error:", err.message);
  }
}

// Auto init table on import
ensureTable();

async function getNotes() {
  try {
    const [rows] = await db.query(`
      SELECT
        n.id,
        n.user_id AS userId,
        n.note_text AS noteText,
        n.music_track AS musicTrack,
        n.created_at AS createdAt,
        u.username,
        u.profile_image AS profileImage
      FROM notes n
      JOIN users u ON n.user_id = u.id
      WHERE n.created_at >= NOW() - INTERVAL 24 HOUR
      ORDER BY n.created_at DESC
    `);
    return rows.map((r) => ({
      ...r,
      musicTrack: typeof r.musicTrack === "string" ? JSON.parse(r.musicTrack) : r.musicTrack,
    }));
  } catch (error) {
    console.error("getNotes model error:", error);
    return [];
  }
}

async function createNote(userId, noteText, musicTrack = null) {
  try {
    await db.query("DELETE FROM notes WHERE user_id = ?", [userId]);

    const musicTrackJson = musicTrack ? JSON.stringify(musicTrack) : null;
    const [result] = await db.query(
      "INSERT INTO notes (user_id, note_text, music_track) VALUES (?, ?, ?)",
      [userId, noteText, musicTrackJson]
    );

    const [rows] = await db.query(`
      SELECT
        n.id,
        n.user_id AS userId,
        n.note_text AS noteText,
        n.music_track AS musicTrack,
        n.created_at AS createdAt,
        u.username,
        u.profile_image AS profileImage
      FROM notes n
      JOIN users u ON n.user_id = u.id
      WHERE n.id = ?
    `, [result.insertId]);

    if (rows.length > 0) {
      const r = rows[0];
      return {
        ...r,
        musicTrack: typeof r.musicTrack === "string" ? JSON.parse(r.musicTrack) : r.musicTrack,
      };
    }
    return null;
  } catch (error) {
    console.error("createNote model error:", error);
    throw error;
  }
}

async function deleteNote(userId, noteId) {
  try {
    const [result] = await db.query(
      "DELETE FROM notes WHERE id = ? AND user_id = ?",
      [noteId, userId]
    );
    return result.affectedRows > 0;
  } catch (error) {
    console.error("deleteNote model error:", error);
    return false;
  }
}

module.exports = {
  getNotes,
  createNote,
  deleteNote,
};
