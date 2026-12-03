const db = require("../config/db");
const userDeviceModel = require("../models/userDeviceModel");
const { getMessaging } = require("../config/firebase");

function toStringData(data = {}) {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, String(value ?? "")]),
  );
}

async function sendPushNotificationToTokens(tokens, notification, data = {}) {
  if (!tokens.length) return { sent: 0, failed: 0, deactivated: 0 };

  try {
    const messaging = getMessaging();
    const response = await messaging.sendEachForMulticast({
      tokens,
      notification,
      data: toStringData(data),
      android: { priority: "high" },
      apns: { headers: { "apns-priority": "10" } },
    });

    let deactivated = 0;
    const invalidErrors = new Set([
      "messaging/invalid-registration-token",
      "messaging/registration-token-not-registered",
      "messaging/unregistered",
    ]);

    for (let index = 0; index < response.responses.length; index += 1) {
      const result = response.responses[index];
      if (
        !result.success &&
        invalidErrors.has(result.error?.code)
      ) {
        await userDeviceModel.deactivateDeviceToken(tokens[index]);
        deactivated += 1;
      }
    }

    return {
      sent: response.successCount,
      failed: response.failureCount,
      deactivated,
    };
  } catch (error) {
    console.error("FCM push delivery failed:", error.message);
    return { sent: 0, failed: tokens.length, deactivated: 0 };
  }
}

async function sendPushNotificationToUser(userId, notification, data = {}) {
  try {
    const tokens = await userDeviceModel.getActiveDeviceTokensByUserId(userId);
    return await sendPushNotificationToTokens(tokens, notification, data);
  } catch (error) {
    console.error("FCM notification preparation failed:", error.message);
    return { sent: 0, failed: 0, deactivated: 0 };
  }
}

async function sendPostLikeNotification(receiverId, senderId, postId) {
  if (Number(receiverId) === Number(senderId)) return null;

  let senderName = "Someone";
  try {
    const [rows] = await db.query(
      "SELECT username FROM users WHERE id = ? LIMIT 1",
      [senderId],
    );
    if (rows[0]?.username) senderName = rows[0].username;
  } catch (error) {
    console.error("Could not load post like sender name:", error.message);
  }

  return sendPushNotificationToUser(
    receiverId,
    {
      title: `${senderName} liked your post`,
      body: `${senderName} liked your post.`,
    },
    {
      type: "post_like",
      postId,
      senderId,
    },
  );
}

module.exports = {
  sendPushNotificationToUser,
  sendPushNotificationToTokens,
  sendPostLikeNotification,
};
