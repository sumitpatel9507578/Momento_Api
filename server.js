require("dotenv").config();

const http = require("node:http");
const app = require("./src/app");
const db = require("./src/config/db");
const attachChatSocket = require("./src/services/chatSocket");
const openWaOtp = require("./src/services/openWaOtpService");

const PORT = process.env.PORT || 3500;

// Verify the database before starting the HTTP server
async function startServer() {
  try {
    const connection = await db.getConnection();
    connection.release();
    console.log("Database connected successfully");

    const server = http.createServer(app);
    attachChatSocket(server);
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on port ${PORT}`);
      openWaOtp
        .checkGatewayHealth()
        .then((health) => {
          if (!health.configured || !health.reachable) {
            console.warn("[OPENWA-OTP] Gateway warning:", health.error);
          } else if (!health.whatsappReady) {
            console.warn(
              `[OPENWA-OTP] Gateway reachable at ${health.baseUrl}, but NO WhatsApp sender is linked/active yet (${health.activeSenders}/${health.totalSenders} senders). Open ${health.baseUrl} to pair your WhatsApp number.`,
            );
          } else {
            console.log(
              `[OPENWA-OTP] Gateway ready at ${health.baseUrl} (provider=${health.provider}, app=${health.appSlug}, activeSenders=${health.activeSenders})`,
            );
          }
        })
        .catch(() => {});
    });
  } catch (error) {
    console.error(
      `Database connection failed at ${process.env.DB_HOST}:${process.env.DB_PORT || 3306}. ` +
        "Start MySQL or update DB_HOST/DB_USER/DB_PASSWORD/DB_NAME in .env.",
    );
    console.error({
      code: error.code,
      errno: error.errno,
      message: error.message,
    });
    process.exitCode = 1;
  }
}

startServer();

//////////////////////////////////////////////////////////////////////////////////////////////////////
