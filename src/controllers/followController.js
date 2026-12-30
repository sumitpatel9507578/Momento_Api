const followModel = require("../models/followModel");
const userModel = require("../models/userModel");
const notificationModel = require("../models/notificationModel");
const notificationService = require("../services/notificationService");

// Follow another user while preventing self-follows and duplicates
async function followUser(req, res) {
  try {
    const targetUserId = Number(req.params.userId);

    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({
        success: false,
        message: "A valid userId is required",
        data: null,
      });
    }

    if (req.user.id === targetUserId) {
      return res.status(400).json({
        success: false,
        message: "You cannot follow yourself",
        data: null,
      });
    }

    const existingFollow = await followModel.getFollow(
      req.user.id,
      targetUserId,
    );

    const targetUser = await userModel.getUserById(targetUserId);

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: "Target user not found",
        data: null,
      });
    }
    if (existingFollow) {
      // Toggle: If already following, unfollow
      await followModel.deleteFollow(req.user.id, targetUserId);
      return res.status(200).json({
        success: true,
        message: "User unfollowed successfully",
        isFollowing: false,
      });
    }

    await followModel.createFollow(req.user.id, targetUserId);
    await notificationModel.createNotification(
      targetUserId,
      req.user.id,
      "follow",
      "user",
      req.user.id,
    );
    void notificationService.sendActivityPushNotification(
      targetUserId,
      req.user.id,
      "follow",
      "user",
      req.user.id,
    );

    return res.status(201).json({
      success: true,
      message: "User followed successfully",
      isFollowing: true,
    });
  } catch (error) {
    console.error("Follow toggle error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to update follow status",
      data: null,
    });
  }
}

async function getFollowers(req, res) {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({
        success: false,
        message: "A valid userId is required",
        data: [],
      });
    }

    const followers = await followModel.getFollowers(userId, req.user.id);
    return res.status(200).json({
      success: true,
      message: "Followers fetched successfully",
      data: followers,
    });
  } catch (error) {
    console.error("Get followers error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch followers",
      data: [],
    });
  }
}

async function getFollowing(req, res) {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({
        success: false,
        message: "A valid userId is required",
        data: [],
      });
    }

    const following = await followModel.getFollowing(userId, req.user.id);
    return res.status(200).json({
      success: true,
      message: "Following fetched successfully",
      data: following,
    });
  } catch (error) {
    console.error("Get following error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch following",
      data: [],
    });
  }
}

module.exports = {
  followUser,
  getFollowers,
  getFollowing,
};
