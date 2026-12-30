const db = require("../config/db");
const userDeviceModel = require("../models/userDeviceModel");
const { getMessaging } = require("../config/firebase");

const MAX_MULTICAST_TOKENS = 500;
const INVALID_TOKEN_CODES = new Set([
  "messaging/invalid-registration-token",
  "messaging/registration-token-not-registered",
  "messaging/unregistered",
]);

function toStringData(data = {}) {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, String(value ?? "")]),
  );
}

function safeErrorCode(error) {
  return typeof error?.code === "string" &&
    /^[a-z0-9._/-]{1,100}$/i.test(error.code)
    ? error.code
    : "unknown";
}

async function sendPushNotificationToTokens(tokens, notification, data = {}) {
  if (!tokens.length) return { sent: 0, failed: 0, deactivated: 0 };

  let sent = 0;
  let failed = 0;
  let deactivated = 0;
  const invalidTokens = [];
  let messaging;

  try {
    messaging = getMessaging();
  } catch (error) {
    console.error("FCM initialization failed before delivery.", {
      code: safeErrorCode(error),
      tokenCount: tokens.length,
    });
    return { sent, failed: tokens.length, deactivated };
  }

  for (let start = 0; start < tokens.length; start += MAX_MULTICAST_TOKENS) {
    const batch = tokens.slice(start, start + MAX_MULTICAST_TOKENS);
    try {
      const response = await messaging.sendEachForMulticast({
        tokens: batch,
        notification,
        data: toStringData(data),
        android: {
          priority: "high",
          notification: {
            channelId: "high_importance_channel",
            sound: "default",
          },
        },
        apns: {
          headers: { "apns-priority": "10" },
          payload: { aps: { sound: "default" } },
        },
      });

      sent += response.successCount;
      failed += response.failureCount;
      for (let index = 0; index < response.responses.length; index += 1) {
        const result = response.responses[index];
        if (!result.success && INVALID_TOKEN_CODES.has(result.error?.code)) {
          invalidTokens.push(batch[index]);
        }
      }

      if (response.failureCount > 0) {
        const codes = [
          ...new Set(
            response.responses
              .filter((result) => !result.success)
              .map((result) => safeErrorCode(result.error)),
          ),
        ];
        console.error("FCM batch delivery had failures.", {
          code: codes.join(","),
          failed: response.failureCount,
        });
      }
    } catch (error) {
      failed += batch.length;
      console.error("FCM batch delivery failed.", {
        code: safeErrorCode(error),
        tokenCount: batch.length,
      });
    }
  }

  const cleanupResults = await Promise.allSettled(
    invalidTokens.map((token) => userDeviceModel.deactivateDeviceToken(token)),
  );
  cleanupResults.forEach((result) => {
    if (result.status === "fulfilled") {
      deactivated += 1;
    } else {
      console.error("Could not deactivate an invalid FCM token.", {
        code: safeErrorCode(result.reason),
      });
    }
  });

  return { sent, failed, deactivated };
}

async function getFallbackUserDeviceToken(userId) {
  try {
    const [rows] = await db.query(
      "SELECT device_token FROM users WHERE id = ? LIMIT 1",
      [userId],
    );
    const token = rows[0]?.device_token;
    return typeof token === "string" && token.trim() ? [token.trim()] : [];
  } catch {
    return [];
  }
}

async function sendPushNotificationToUser(userId, notification, data = {}) {
  try {
    let tokens = await userDeviceModel.getActiveDeviceTokensByUserId(userId);
    if (!tokens.length) {
      tokens = await getFallbackUserDeviceToken(userId);
    }
    return await sendPushNotificationToTokens(tokens, notification, data);
  } catch (error) {
    console.error("FCM notification preparation failed.", {
      code: safeErrorCode(error),
    });
    return { sent: 0, failed: 0, deactivated: 0 };
  }
}

async function sendMessagePushNotification(recipientId, senderId, previewText = "") {
  if (!recipientId || Number(recipientId) === Number(senderId)) return null;

  let senderName = "Someone";
  try {
    const [rows] = await db.query(
      "SELECT username FROM users WHERE id = ? LIMIT 1",
      [senderId],
    );
    if (rows[0]?.username) senderName = rows[0].username;
  } catch (error) {
    console.error("Could not load message sender name.", {
      code: safeErrorCode(error),
    });
  }

  const body =
    typeof previewText === "string" && previewText.trim()
      ? previewText.trim().slice(0, 120)
      : "Sent you a message";

  return sendPushNotificationToUser(
    recipientId,
    { title: senderName, body },
    { type: "message", entityType: "message", entityId: senderId, actorId: senderId },
  );
}

async function sendActivityPushNotification(
  recipientId,
  actorId,
  eventType,
  entityType,
  entityId,
) {
  if (!recipientId || Number(recipientId) === Number(actorId)) return null;

  let actorName = "Someone";
  try {
    const [rows] = await db.query(
      "SELECT username FROM users WHERE id = ? LIMIT 1",
      [actorId],
    );
    if (rows[0]?.username) actorName = rows[0].username;
  } catch (error) {
    console.error("Could not load notification actor name.", {
      code: safeErrorCode(error),
    });
  }

  const action = {
    follow: "started following you",
    like: entityType === "comment" ? "liked your comment" : "liked your content",
    comment: "commented on your content",
    reply: "replied to your comment",
    mention: "mentioned you in a story",
  }[eventType] || "sent you a notification";

  return sendPushNotificationToUser(
    recipientId,
    { title: `${actorName} ${action}`, body: `${actorName} ${action}.` },
    { type: eventType, entityType, entityId, actorId },
  );
}

async function sendPostLikeNotification(receiverId, senderId, postId) {
  return sendActivityPushNotification(
    receiverId,
    senderId,
    "like",
    "post",
    postId,
  );
}

module.exports = {
  sendPushNotificationToUser,
  sendPushNotificationToTokens,
  sendActivityPushNotification,
  sendMessagePushNotification,
  sendPostLikeNotification,
};
