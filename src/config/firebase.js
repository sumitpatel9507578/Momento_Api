const {
  initializeApp,
  getApps,
  cert,
  applicationDefault,
} = require("firebase-admin/app");
const { getMessaging: getFirebaseMessaging } = require("firebase-admin/messaging");

let firebaseApp = null;

function getServiceAccount() {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawServiceAccount) {
    let serviceAccount;
    try {
      const cleaned = rawServiceAccount.trim().replace(/^['"]|['"]$/g, "");
      serviceAccount = JSON.parse(cleaned);
      if (typeof serviceAccount.private_key === "string") {
        serviceAccount.private_key = serviceAccount.private_key.replace(
          /\\n/g,
          "\n",
        );
      }
      if (typeof serviceAccount.privateKey === "string") {
        serviceAccount.privateKey = serviceAccount.privateKey.replace(
          /\\n/g,
          "\n",
        );
      }
    } catch {
      const error = new Error("Firebase service-account JSON is invalid");
      error.code = "firebase/invalid-configuration";
      throw error;
    }

    const projectId = serviceAccount.project_id || serviceAccount.projectId;
    const clientEmail = serviceAccount.client_email || serviceAccount.clientEmail;
    const privateKey = serviceAccount.private_key || serviceAccount.privateKey;
    if (![projectId, clientEmail, privateKey].every(
      (value) => typeof value === "string" && value.trim(),
    )) {
      const error = new Error("Firebase service-account JSON is incomplete");
      error.code = "firebase/invalid-configuration";
      throw error;
    }
    return serviceAccount;
  }

  const individualCredentialKeys = [
    process.env.FIREBASE_PROJECT_ID,
    process.env.FIREBASE_CLIENT_EMAIL,
    process.env.FIREBASE_PRIVATE_KEY,
  ];
  if (individualCredentialKeys.some(Boolean)) {
    if (!individualCredentialKeys.every(Boolean)) {
      const error = new Error("Firebase service-account environment variables are incomplete");
      error.code = "firebase/invalid-configuration";
      throw error;
    }
    return {
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    };
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return null;
  }

  const error = new Error(
    "Firebase is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON or the FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY variables.",
  );
  error.code = "firebase/missing-configuration";
  throw error;
}

function initializeFirebase() {
  if (firebaseApp) return firebaseApp;

  const existingDefaultApp = getApps().find((app) => app.name === "[DEFAULT]");
  if (existingDefaultApp) {
    firebaseApp = existingDefaultApp;
    return firebaseApp;
  }

  try {
    const serviceAccount = getServiceAccount();
    const credential = serviceAccount
      ? cert(serviceAccount)
      : applicationDefault();

    firebaseApp = initializeApp({ credential });
    console.info("Firebase Admin initialized.");
    return firebaseApp;
  } catch (error) {
    const code = error.code || "firebase/initialization-failed";
    console.error("Firebase Admin initialization failed.", { code, message: error.message });
    throw error;
  }
}

function getMessaging() {
  return getFirebaseMessaging(initializeFirebase());
}

module.exports = {
  initializeFirebase,
  getMessaging,
};
