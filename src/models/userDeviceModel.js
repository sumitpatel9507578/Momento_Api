const db = require("../config/db");

async function saveOrUpdateDeviceToken(userId, fcmToken, deviceType = "android") {
  await db.query(
    `INSERT INTO user_devices (user_id, fcm_token, device_type, is_active, last_seen_at)
     VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP)
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id),
       device_type = VALUES(device_type),
       is_active = 1,
       last_seen_at = CURRENT_TIMESTAMP`,
    [userId, fcmToken, deviceType],
  );
}

async function getActiveDeviceTokensByUserId(userId) {
  const [rows] = await db.query(
    `SELECT fcm_token
     FROM user_devices
     WHERE user_id = ? AND is_active = 1
     ORDER BY last_seen_at DESC`,
    [userId],
  );
  return rows.map((row) => row.fcm_token).filter(Boolean);
}

async function deactivateDeviceToken(fcmToken) {
  await db.query(
    "UPDATE user_devices SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE fcm_token = ?",
    [fcmToken],
  );
}

async function deactivateUserDevice(userId, fcmToken) {
  await db.query(
    "UPDATE user_devices SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND fcm_token = ?",
    [userId, fcmToken],
  );
}

module.exports = {
  saveOrUpdateDeviceToken,
  getActiveDeviceTokensByUserId,
  deactivateDeviceToken,
  deactivateUserDevice,
};
