import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const expectedEmail = "owner@legacyleatherhouse.pk";
const uid = process.env.LLH_OWNER_UID?.trim();
const confirmedEmail = process.env.LLH_OWNER_CONFIRM_EMAIL?.trim().toLowerCase();

if (!uid || confirmedEmail !== expectedEmail) {
  throw new Error("Set LLH_OWNER_UID and LLH_OWNER_CONFIRM_EMAIL to the exact verified owner identity.");
}

initializeApp({ credential: applicationDefault(), projectId: "legacy-leathers" });
const auth = getAuth();
const db = getFirestore();

const user = await auth.getUser(uid);
if ((user.email ?? "").toLowerCase() !== expectedEmail || user.emailVerified !== true || user.disabled) {
  throw new Error("Owner account must exist, be enabled, and have the verified owner email.");
}

const claims = { ...(user.customClaims ?? {}), role: "super_admin" };
await auth.setCustomUserClaims(uid, claims);
await auth.revokeRefreshTokens(uid);
await db.collection("users").doc(uid).set({
  email: expectedEmail,
  fullName: user.displayName ?? "Legacy Leather House Owner",
  role: "super_admin",
  status: "active",
  ownerProvisionedAt: FieldValue.serverTimestamp(),
  updatedAt: FieldValue.serverTimestamp()
}, { merge: true });
await db.collection("audit_logs").add({
  action: "owner.bootstrap.completed",
  entity: "user",
  entityId: uid,
  details: { role: "super_admin", method: "trusted_admin_sdk_script" },
  actorUid: uid,
  actorEmail: expectedEmail,
  createdAt: FieldValue.serverTimestamp()
});

console.log("Owner custom claim provisioned. Ask the owner to sign out and sign in again to refresh the ID token.");
