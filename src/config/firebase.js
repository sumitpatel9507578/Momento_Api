const admin = require("firebase-admin");

let firebaseApp = null;

function getServiceAccount() {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawServiceAccount) {
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(rawServiceAccount);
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

  const existingDefaultApp = admin.apps.find((app) => app.name === "[DEFAULT]");
  if (existingDefaultApp) {
    firebaseApp = existingDefaultApp;
    return firebaseApp;
  }

  try {
    const serviceAccount = getServiceAccount();
    const credential = serviceAccount
      ? admin.credential.cert(serviceAccount)
      : admin.credential.applicationDefault();

    firebaseApp = admin.initializeApp({ credential });
    console.info("Firebase Admin initialized.");
    return firebaseApp;
  } catch (error) {
    const code = error.code || "firebase/initialization-failed";
    console.error("Firebase Admin initialization failed.", { code });
    throw error;
  }
}

function getMessaging() {
  return admin.messaging(initializeFirebase());
}

module.exports = {
  initializeFirebase,
  getMessaging,
};
