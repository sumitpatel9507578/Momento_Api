const notificationModel = require("../models/notificationModel");
const userDeviceModel = require("../models/userDeviceModel");
const notificationService = require("../services/notificationService");

// Get notifications for the authenticated user
async function getNotifications(req, res) {
  try {
    const notifications = await notificationModel.getNotificationsByUserId(
      req.user.id,
    );

    return res.status(200).json({
      success: true,
      message: "Notifications fetched successfully",
      data: notifications,
    });
  } catch (error) {
    console.error("Get notifications error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch notifications",
      data: null,
    });
  }
}

async function markRead(req, res) {
  const notificationId = Number(req.params.id);
  if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
    return res.status(400).json({ success: false, message: "A valid notification ID is required" });
  }
  try {
    const updated = await notificationModel.markNotificationAsRead(
      notificationId,
      req.user.id,
    );
    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Notification not found",
      });
    }
    return res.json({ success: true, data: { id: notificationId, isRead: true } });
  } catch (error) {
    console.error("Mark notification read error:", error);
    return res.status(500).json({ success: false, message: "Failed to update notification" });
  }
}

async function markAllRead(req, res) {
  try {
    const updatedCount = await notificationModel.markAllNotificationsAsRead(
      req.user.id,
    );
    return res.json({
      success: true,
      data: { updatedCount },
    });
  } catch (error) {
    console.error("Mark all notifications read error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update notifications",
    });
  }
}

async function registerDevice(req, res) {
  const fcmToken =
    typeof req.body.fcmToken === "string"
      ? req.body.fcmToken.trim()
      : typeof req.body.fcm_token === "string"
        ? req.body.fcm_token.trim()
        : "";
  const deviceType =
    typeof req.body.deviceType === "string"
      ? req.body.deviceType.trim().slice(0, 20)
      : typeof req.body.device_type === "string"
        ? req.body.device_type.trim().slice(0, 20)
        : "android";

  if (!fcmToken) {
    return res.status(400).json({
      success: false,
      message: "FCM token is required",
    });
  }

  try {
    await userDeviceModel.saveOrUpdateDeviceToken(
      req.user.id,
      fcmToken,
      deviceType,
    );
    return res.status(200).json({
      success: true,
      message: "Device registered successfully",
      data: null,
    });
  } catch (error) {
    console.error("Register device token error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to register device",
    });
  }
}

async function deactivateDevice(req, res) {
  const rawToken =
    req.body?.fcmToken ??
    req.body?.fcm_token ??
    req.body?.deviceToken ??
    req.body?.device_token ??
    req.query?.fcmToken ??
    req.query?.fcm_token ??
    req.query?.deviceToken ??
    req.query?.device_token ??
    "";
  const fcmToken = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!fcmToken) {
    return res.status(400).json({
      success: false,
      message: "FCM token is required",
    });
  }
  try {
    await userDeviceModel.deactivateUserDevice(req.user.id, fcmToken);
    return res.json({ success: true, data: null });
  } catch (error) {
    console.error("Deactivate device token error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to deactivate device",
    });
  }
}

async function sendTestNotification(req, res) {
  try {
    const tokens = await userDeviceModel.getActiveDeviceTokensByUserId(req.user.id);
    const result = await notificationService.sendPushNotificationToUser(
      req.user.id,
      {
        title: "Momento Test",
        body: "Push notifications are working!",
      },
      { type: "test", entityType: "system", entityId: req.user.id, actorId: req.user.id },
    );
    return res.status(200).json({
      success: result.sent > 0,
      message:
        result.sent > 0
          ? "Test notification sent"
          : "No push delivered. Check Firebase credentials and registered device tokens.",
      data: { activeTokenCount: tokens.length, ...result },
    });
  } catch (error) {
    console.error("Test notification error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to send test notification",
    });
  }
}

module.exports = {
  getNotifications,
  markRead,
  markAllRead,
  registerDevice,
  deactivateDevice,
  sendTestNotification,
};
