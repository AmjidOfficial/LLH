import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { z } from "zod";

initializeApp();

const db = getFirestore();
const auth = getAuth();
const REGION = "asia-south1";
const OWNER_EMAIL = "owner@legacyleatherhouse.pk";

const staffRoles = [
  "admin",
  "inventory_manager",
  "content_manager",
  "order_manager"
] as const;

type StaffRole = typeof staffRoles[number];

const staffCreateSchema = z.object({
  email: z.string().trim().email().max(254),
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(30).optional().default(""),
  role: z.enum(staffRoles)
});

const staffUpdateSchema = z.object({
  uid: z.string().trim().min(1).max(128),
  role: z.enum(staffRoles).optional(),
  status: z.enum(["active", "disabled"]).optional()
}).refine((value) => value.role !== undefined || value.status !== undefined);

async function requireSuperAdmin(request: CallableRequest<unknown>) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in with an administrator account.");
  }

  const email = String(request.auth.token.email ?? "").toLowerCase();
  const tokenRole = String(request.auth.token.role ?? "");
  const userSnapshot = await db.collection("users").doc(request.auth.uid).get();
  const profileRole = String(userSnapshot.get("role") ?? "");
  const status = String(userSnapshot.get("status") ?? "active");

  if (status !== "active") {
    throw new HttpsError("permission-denied", "This account is disabled.");
  }

  const allowed = email === OWNER_EMAIL || tokenRole === "super_admin" || profileRole === "super_admin";
  if (!allowed) {
    throw new HttpsError("permission-denied", "Only the owner or a Super Admin can manage staff.");
  }

  return { uid: request.auth.uid, email };
}

export const staffCreate = onCall({ region: REGION, maxInstances: 5 }, async (request) => {
  const actor = await requireSuperAdmin(request);
  const parsed = staffCreateSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Check the staff name, email, phone and role.");
  }

  const input = parsed.data;
  const email = input.email.toLowerCase();

  try {
    const existing = await auth.getUserByEmail(email);
    if (existing) {
      throw new HttpsError("already-exists", "An account already exists for this email.");
    }
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
  }

  const user = await auth.createUser({
    email,
    displayName: input.fullName,
    disabled: false
  });

  try {
    await auth.setCustomUserClaims(user.uid, { role: input.role });
    const now = FieldValue.serverTimestamp();

    await db.collection("users").doc(user.uid).set({
      email,
      fullName: input.fullName,
      phone: input.phone || null,
      role: input.role,
      status: "active",
      createdAt: now,
      updatedAt: now,
      createdByUid: actor.uid
    });

    await db.collection("audit_logs").add({
      action: "staff.created",
      entity: "user",
      entityId: user.uid,
      details: { email, role: input.role },
      actorUid: actor.uid,
      actorEmail: actor.email,
      createdAt: now
    });

    const passwordSetupLink = await auth.generatePasswordResetLink(email);
    return { user: { uid: user.uid, email, fullName: input.fullName, role: input.role, status: "active" }, passwordSetupLink };
  } catch (error) {
    await auth.deleteUser(user.uid).catch(() => undefined);
    logger.error("Staff provisioning failed; created Auth user was rolled back.", { uid: user.uid, error });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Staff account setup failed. No staff account was retained.");
  }
});

export const staffUpdate = onCall({ region: REGION, maxInstances: 5 }, async (request) => {
  const actor = await requireSuperAdmin(request);
  const parsed = staffUpdateSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "A valid staff account and change are required.");
  }

  const input = parsed.data;
  if (input.uid === actor.uid && input.status === "disabled") {
    throw new HttpsError("failed-precondition", "You cannot disable your own account.");
  }

  const target = await auth.getUser(input.uid);
  const targetEmail = (target.email ?? "").toLowerCase();
  if (targetEmail === OWNER_EMAIL) {
    throw new HttpsError("permission-denied", "The owner account cannot be changed from staff management.");
  }

  const targetProfile = db.collection("users").doc(input.uid);
  const snapshot = await targetProfile.get();
  const currentRole = String(snapshot.get("role") ?? target.customClaims?.role ?? "customer");
  const currentStatus = String(snapshot.get("status") ?? "active");

  if (currentRole === "super_admin" && (input.role !== undefined || input.status === "disabled")) {
    const activeAdmins = await db.collection("users")
      .where("role", "==", "super_admin")
      .where("status", "==", "active")
      .get();
    if (activeAdmins.size <= 1) {
      throw new HttpsError("failed-precondition", "The last active Super Admin cannot be demoted or disabled.");
    }
  }

  const nextRole = input.role ?? currentRole;
  const nextStatus = input.status ?? currentStatus;
  if (!staffRoles.includes(nextRole as StaffRole)) {
    throw new HttpsError("failed-precondition", "This account is not a managed staff role.");
  }

  await auth.setCustomUserClaims(input.uid, { ...(target.customClaims ?? {}), role: nextRole });
  await auth.updateUser(input.uid, { disabled: nextStatus !== "active" });
  await targetProfile.set({
    role: nextRole,
    status: nextStatus,
    updatedAt: FieldValue.serverTimestamp(),
    updatedByUid: actor.uid
  }, { merge: true });

  await db.collection("audit_logs").add({
    action: "staff.updated",
    entity: "user",
    entityId: input.uid,
    details: { previousRole: currentRole, role: nextRole, previousStatus: currentStatus, status: nextStatus },
    actorUid: actor.uid,
    actorEmail: actor.email,
    createdAt: FieldValue.serverTimestamp()
  });

  return { ok: true, uid: input.uid, role: nextRole, status: nextStatus };
});

export const backendHealth = onCall({ region: REGION, maxInstances: 2 }, async () => {
  return { ok: true, service: "llh-functions", region: REGION, timestamp: new Date().toISOString() };
});
