const db = require("../config/db");

// Get notifications for a user
async function getNotificationsByUserId(userId) {
  const [rows] = await db.query(
    `SELECT n.*, u.username as actorName, u.profile_image as actorImage
     FROM notifications n
     JOIN users u ON n.actor_id = u.id
     WHERE n.user_id = ?
     ORDER BY n.created_at DESC`,
    [userId]
  );
  return rows;
}

async function createNotification(userId, actorId, eventType, entityType, entityId) {
  if (Number(userId) === Number(actorId)) return;
  await db.query(
    `INSERT INTO notifications
       (user_id, actor_id, event_type, entity_type, entity_id, is_read)
     VALUES (?, ?, ?, ?, ?, 0)`,
    [userId, actorId, eventType, entityType, entityId],
  );
}

async function markNotificationAsRead(notificationId, userId) {
  const [result] = await db.query(
    "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
    [notificationId, userId],
  );
  if (result.affectedRows > 0) return true;

  const [rows] = await db.query(
    "SELECT id FROM notifications WHERE id = ? AND user_id = ? LIMIT 1",
    [notificationId, userId],
  );
  return rows.length > 0;
}

async function markAllNotificationsAsRead(userId) {
  const [result] = await db.query(
    "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0",
    [userId],
  );
  return result.affectedRows;
}

module.exports = {
  getNotificationsByUserId,
  createNotification,
  markNotificationAsRead,
  markAllNotificationsAsRead,
};
