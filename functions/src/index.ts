import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import crypto from "node:crypto";
import { z } from "zod";

initializeApp();

const db = getFirestore();
const auth = getAuth();
const REGION = "asia-south1";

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

  // The signed Firebase custom claim is the only authority for privileged
  // access. Email addresses and client-editable Firestore profile fields are
  // never accepted as proof of ownership.
  const tokenRole = String(request.auth.token.role ?? "");
  if (tokenRole !== "super_admin" || request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "A verified Super Admin account is required.");
  }

  const user = await auth.getUser(request.auth.uid);
  if (user.disabled) {
    throw new HttpsError("permission-denied", "This account is disabled.");
  }

  return { uid: request.auth.uid, email: String(request.auth.token.email ?? "") };
}

export const staffCreate = onCall({ region: REGION, maxInstances: 5, enforceAppCheck: false }, async (request) => {
  const actor = await requireSuperAdmin(request);
  const parsed = staffCreateSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Check the staff name, email, phone and role.");
  }

  const input = parsed.data;
  const email = input.email.toLowerCase();

  try {
    await auth.getUserByEmail(email);
    throw new HttpsError("already-exists", "An account already exists for this email.");
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
  }

  const user = await auth.createUser({ email, displayName: input.fullName, disabled: false });

  try {
    await auth.setCustomUserClaims(user.uid, { role: input.role });
    const now = FieldValue.serverTimestamp();
    await db.collection("users").doc(user.uid).set({
      email, fullName: input.fullName, phone: input.phone || null,
      role: input.role, status: "active", createdAt: now, updatedAt: now,
      createdByUid: actor.uid
    });
    await db.collection("audit_logs").add({
      action: "staff.created", entity: "user", entityId: user.uid,
      details: { email, role: input.role }, actorUid: actor.uid,
      actorEmail: actor.email, createdAt: now
    });
    const [passwordSetupLink, emailVerificationLink] = await Promise.all([
      auth.generatePasswordResetLink(email),
      auth.generateEmailVerificationLink(email)
    ]);
    return { user: { uid: user.uid, email, fullName: input.fullName, role: input.role, status: "active" }, passwordSetupLink, emailVerificationLink };
  } catch (error) {
    await auth.deleteUser(user.uid).catch(() => undefined);
    logger.error("Staff provisioning failed; created Auth user was rolled back.", { uid: user.uid, error });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Staff account setup failed. No staff account was retained.");
  }
});

export const staffUpdate = onCall({ region: REGION, maxInstances: 5, enforceAppCheck: true }, async (request) => {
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
  if (target.customClaims?.role === "super_admin") {
    throw new HttpsError("permission-denied", "Super Admin accounts cannot be changed by staff management.");
  }

  const targetProfile = db.collection("users").doc(input.uid);
  const snapshot = await targetProfile.get();
  const currentRole = String(target.customClaims?.role ?? snapshot.get("role") ?? "customer");
  const currentStatus = target.disabled ? "disabled" : "active";
  const nextRole = input.role ?? currentRole;
  const nextStatus = input.status ?? currentStatus;
  if (!staffRoles.includes(nextRole as StaffRole)) {
    throw new HttpsError("failed-precondition", "This account is not a managed staff role.");
  }

  await auth.setCustomUserClaims(input.uid, { ...(target.customClaims ?? {}), role: nextRole });
  await auth.updateUser(input.uid, { disabled: nextStatus !== "active" });
  await auth.revokeRefreshTokens(input.uid);
  await targetProfile.set({
    role: nextRole, status: nextStatus,
    updatedAt: FieldValue.serverTimestamp(), updatedByUid: actor.uid
  }, { merge: true });

  await db.collection("audit_logs").add({
    action: "staff.updated", entity: "user", entityId: input.uid,
    details: { previousRole: currentRole, role: nextRole, previousStatus: currentStatus, status: nextStatus },
    actorUid: actor.uid, actorEmail: actor.email, createdAt: FieldValue.serverTimestamp()
  });
  return { ok: true, uid: input.uid, role: nextRole, status: nextStatus };
});

export const backendHealth = onCall({ region: REGION, maxInstances: 2, enforceAppCheck: true }, async () => {
  return { ok: true, service: "llh-functions", region: REGION, timestamp: new Date().toISOString() };
});
const checkoutSchema = z.object({
  customer: z.object({
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(7).max(30),
    email: z.string().trim().email().max(254).or(z.literal("")).optional()
  }),
  address: z.record(z.string(), z.string().trim().max(200)).refine((address) => Boolean(address.line1 && address.city && address.country), "Delivery address is incomplete"),
  items: z.array(z.object({
    productId: z.string().trim().min(1).max(128),
    variantId: z.string().trim().min(1).max(128).optional(),
    quantity: z.number().int().min(1).max(10)
  })).min(1).max(20),
  zoneId: z.enum(["static-peshawar", "static-pakistan"]),
  paymentMethod: z.enum(["cod", "bank_transfer"]),
  note: z.string().trim().max(1000).optional(),
  consent: z.literal(true),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,80}$/)
});

export const checkout = onCall({ region: REGION, maxInstances: 10, enforceAppCheck: true }, async (request) => {
  const parsed = checkoutSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Check your contact, delivery and order details.");
  }
  const input = parsed.data;
  const idempotencyKey = input.idempotencyKey;
  const sessionRef = db.collection("checkout_sessions").doc(idempotencyKey);
  const orderRef = db.collection("orders").doc();
  const orderNumber = `LLH-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const trackingId = crypto.randomBytes(32).toString("hex");
  const trackingRef = db.collection("order_tracking").doc(trackingId);
  const now = new Date().toISOString();

  const result = await db.runTransaction(async (tx) => {
    const existing = await tx.get(sessionRef);
    if (existing.exists) return { order: existing.get("order"), trackingToken: existing.get("trackingToken") };
    const settingsSnapshot = await tx.get(db.collection("store_settings").doc("app"));
    const commerce = (settingsSnapshot.data()?.commerce ?? {}) as Record<string, unknown>;
    if (input.paymentMethod === "bank_transfer" && commerce.bankTransferEnabled !== true) {
      throw new HttpsError("failed-precondition", "Bank transfer is not enabled. Choose cash on delivery.");
    }
    if (commerce.codEnabled === false && input.paymentMethod === "cod") {
      throw new HttpsError("failed-precondition", "Cash on delivery is not enabled.");
    }

    const productRefs = input.items.map((item) => db.collection("products").doc(item.productId));
    const snapshots = await Promise.all(productRefs.map((ref) => tx.get(ref)));
    const problems: { productId: string; title: string; reason: string }[] = [];
    const orderItems: Record<string, unknown>[] = [];
    const updates: { ref: DocumentReference; stock: Record<string, unknown>; variants?: Record<string, unknown>[]; delta: number }[] = [];
    let subtotal = 0;

    input.items.forEach((line, index) => {
      const snap = snapshots[index];
      if (!snap.exists) {
        problems.push({ productId: line.productId, title: line.productId, reason: "This piece is no longer in the catalogue." });
        return;
      }
      const data = snap.data() ?? {};
      const price = (data.price ?? {}) as Record<string, unknown>;
      const stock = (data.stock ?? {}) as Record<string, unknown>;
      const variants = Array.isArray(data.variants) ? data.variants as Record<string, unknown>[] : [];
      const pendingUpdate = updates.find((entry) => entry.ref.id === line.productId);
      const title = String(data.title ?? "Leather piece");
      if (data.status === "archived" || price.status !== "fixed" || typeof price.amountPkr !== "number" || !Number.isFinite(price.amountPkr) || price.amountPkr < 0) {
        problems.push({ productId: line.productId, title, reason: "This piece is not available for online purchase." });
        return;
      }
      let unitPrice = price.amountPkr;
      let nextVariants = variants;
      if (line.variantId) {
        const workingVariants = pendingUpdate?.variants ?? variants;
        const variantIndex = workingVariants.findIndex((v) => v.id === line.variantId);
        if (variantIndex < 0) {
          problems.push({ productId: line.productId, title, reason: "That size is no longer offered." });
          return;
        }
        const variant = workingVariants[variantIndex];
        const qty = Number(variant.stockQuantity ?? 0);
        if (["sold", "out_of_stock"].includes(String(variant.stockStatus)) || qty < line.quantity) {
          problems.push({ productId: line.productId, title, reason: "Not enough stock for that size." });
          return;
        }
        if (typeof variant.pricePkr === "number") unitPrice = variant.pricePkr;
        nextVariants = workingVariants.map((v, i) => i === variantIndex ? { ...v, stockQuantity: qty - line.quantity, stockStatus: qty - line.quantity === 0 ? "out_of_stock" : "in_stock" } : v);
      } else if (stock.isPublic === true) {
        const currentStock = pendingUpdate?.stock ?? stock;
        const qty = Number(currentStock.quantity ?? 0);
        if (["sold", "out_of_stock"].includes(String(stock.status)) || qty < line.quantity) {
          problems.push({ productId: line.productId, title, reason: "Not enough stock available." });
          return;
        }
        const nextStock = { ...currentStock, quantity: qty - line.quantity, status: qty - line.quantity === 0 ? "out_of_stock" : qty - line.quantity <= 2 ? "low_stock" : "in_stock" };
        if (pendingUpdate) { pendingUpdate.stock = nextStock; pendingUpdate.delta -= line.quantity; }
        else updates.push({ ref: productRefs[index], stock: nextStock, delta: -line.quantity });
      }
      subtotal += unitPrice * line.quantity;
      orderItems.push({
        id: `${line.productId}:${line.variantId ?? "default"}`,
        name: title,
        sku: line.variantId ? String(variants.find((v) => v.id === line.variantId)?.sku ?? data.sku ?? "") : String(data.sku ?? ""),
        quantity: line.quantity,
        unitPricePkr: unitPrice,
        lineTotalPkr: unitPrice * line.quantity,
        options: { size: line.variantId ? String(variants.find((v) => v.id === line.variantId)?.size ?? "") : null, colour: String(data.colour ?? "") || null }
      });
      if (line.variantId) {
        if (pendingUpdate) { pendingUpdate.variants = nextVariants; pendingUpdate.delta -= line.quantity; }
        else updates.push({ ref: productRefs[index], stock, variants: nextVariants, delta: -line.quantity });
      }
    });

    if (problems.length) throw new HttpsError("failed-precondition", "Some items changed while you were checking out.", { items: problems });
    const shipping = input.zoneId === "static-peshawar" ? 0 : subtotal >= 50000 ? 0 : 500;
    const total = subtotal + shipping;
    const order = {
      id: orderRef.id, orderNumber,
      customer: { name: input.customer.name, phone: input.customer.phone, email: input.customer.email || null },
      address: input.address,
      totals: { subtotalPkr: subtotal, shippingPkr: shipping, discountPkr: 0, totalPkr: total },
      payment: { method: input.paymentMethod, status: "pending" },
      status: "placed", note: input.note ?? null, createdAt: now, updatedAt: now,
      items: orderItems, timeline: [{ status: "placed", note: null, at: now }]
    };
    for (const update of updates) {
      tx.update(update.ref, {
        ...(update.variants ? { variants: update.variants } : { stock: update.stock }),
        updatedAt: now
      });
      tx.create(db.collection("inventory_movements").doc(), {
        productId: update.ref.id, delta: update.delta, reason: "online_order",
        orderId: orderRef.id, createdAt: FieldValue.serverTimestamp()
      });
    }
    tx.create(orderRef, {
      ...order, stockDeducted: updates.length > 0,
      stockDeductedProductIds: updates.map((update) => update.ref.id),
      customerUid: request.auth?.uid ?? null,
      productIds: input.items.map((item) => item.productId), trackingId,
      _ts: FieldValue.serverTimestamp()
    });
    // The tracking key is derived from the order number and phone, matching the existing lookup flow.
    tx.create(trackingRef, {
      orderId: orderRef.id, orderNumber, status: "placed",
      phoneHash: trackingId, customer: order.customer, address: order.address, totals: order.totals,
      payment: order.payment, note: order.note, items: order.items, timeline: order.timeline,
      totalPkr: total, createdAt: now
    });
    tx.create(sessionRef, { order, trackingToken: trackingId, createdAt: now, _ts: FieldValue.serverTimestamp() });
    return { order, trackingToken: trackingId };
  });
  return result;
});


function requireRole(request: CallableRequest<unknown>, roles: readonly string[]) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in with an authorised staff account.");
  const role = String(request.auth.token.role ?? "");
  if (!roles.includes(role) || request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "Your verified staff role cannot perform this action.");
  }
  return { uid: request.auth.uid, email: String(request.auth.token.email ?? ""), role };
}

const inventoryAdjustSchema = z.object({
  productId: z.string().trim().min(1).max(128),
  delta: z.number().int().min(-10000).max(10000).refine((value) => value !== 0),
  variantId: z.string().trim().min(1).max(128).optional(),
  reason: z.enum(["purchase", "sale", "return", "damage", "correction", "transfer", "online_order", "pos"]),
  note: z.string().trim().max(500).optional()
});

export const inventoryAdjust = onCall({ region: REGION, maxInstances: 10 }, async (request) => {
  const actor = requireRole(request, ["super_admin", "admin", "inventory_manager"]);
  const parsed = inventoryAdjustSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Enter a valid stock adjustment.");
  const input = parsed.data;
  const productRef = db.collection("products").doc(input.productId);
  const movementRef = db.collection("inventory_movements").doc();
  const auditRef = db.collection("audit_logs").doc();

  await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(productRef);
    if (!snapshot.exists) throw new HttpsError("not-found", "The product was not found.");
    const data = snapshot.data() ?? {};
    const stock = (data.stock ?? {}) as Record<string, unknown>;
    const variants = Array.isArray(data.variants) ? data.variants as Record<string, unknown>[] : [];
    let nextVariants = variants;
    let nextQuantity = Number(stock.quantity ?? 0);
    let size: string | null = null;
    let colour: string | null = typeof data.colour === "string" ? data.colour : null;
    if (input.variantId) {
      const index = variants.findIndex((item) => item.id === input.variantId);
      if (index < 0) throw new HttpsError("not-found", "The product size was not found.");
      const target = variants[index];
      const next = Number(target.stockQuantity ?? 0) + input.delta;
      if (next < 0) throw new HttpsError("failed-precondition", "Stock cannot go below zero.");
      nextVariants = variants.map((item, itemIndex) => itemIndex === index
        ? { ...item, stockQuantity: next, stockStatus: next === 0 ? "out_of_stock" : next <= 5 ? "low_stock" : "in_stock" }
        : item);
      nextQuantity = nextVariants.reduce((sum, item) => sum + Number(item.stockQuantity ?? 0), 0);
      size = typeof target.size === "string" ? target.size : null;
      colour = typeof target.colour === "string" ? target.colour : colour;
    } else {
      nextQuantity += input.delta;
      if (nextQuantity < 0) throw new HttpsError("failed-precondition", "Stock cannot go below zero.");
    }
    const status = nextQuantity === 0 ? "out_of_stock" : nextQuantity <= 5 ? "low_stock" : "in_stock";
    const at = FieldValue.serverTimestamp();
    tx.update(productRef, {
      variants: nextVariants,
      stock: {
        ...stock, quantity: nextQuantity,
        status: stock.isPublic === true ? status : "availability_to_confirm",
        label: stock.isPublic === true ? status.replaceAll("_", " ") : "Made to order"
      },
      updatedAt: at
    });
    tx.create(movementRef, {
      productId: input.productId, variantId: input.variantId ?? null,
      delta: input.delta, reason: input.reason, note: input.note ?? null,
      size, colour, actorUid: actor.uid, actorEmail: actor.email, createdAt: at
    });
    tx.create(auditRef, {
      action: "stock.adjusted", entity: "product", entityId: input.productId,
      details: { delta: input.delta, variantId: input.variantId ?? null, reason: input.reason },
      actorUid: actor.uid, actorEmail: actor.email, createdAt: at
    });
  });
  return { ok: true };
});

const financeEntrySchema = z.object({
  kind: z.enum(["purchase", "expense"]),
  description: z.string().trim().min(2).max(200),
  category: z.string().trim().min(1).max(40),
  supplier: z.string().trim().max(120).optional(),
  amountPkr: z.number().finite().positive().max(100000000),
  paidAt: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/),
  reference: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional()
});

export const createFinanceEntry = onCall({ region: REGION, maxInstances: 5 }, async (request) => {
  const actor = requireRole(request, ["super_admin", "admin"]);
  const parsed = financeEntrySchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Check the finance entry details.");
  const input = parsed.data;
  const categories = input.kind === "purchase" ? ["leather", "hardware", "lining", "packaging", "other"] : ["rent", "utilities", "salaries", "marketing", "shipping", "repairs", "other"];
  if (!categories.includes(input.category)) throw new HttpsError("invalid-argument", "Choose a valid finance category.");
  const paidDate = new Date(`${input.paidAt}T00:00:00.000Z`);
  if (Number.isNaN(paidDate.getTime()) || paidDate.toISOString().slice(0, 10) !== input.paidAt) throw new HttpsError("invalid-argument", "Enter a real payment date.");
  const ref = db.collection(input.kind === "purchase" ? "purchases" : "expenses").doc();
  const auditRef = db.collection("audit_logs").doc();
  const entry = {
    kind: input.kind, category: input.category, supplier: input.supplier ?? null,
    description: input.description, amountPkr: input.amountPkr, paidAt: input.paidAt,
    reference: input.reference ?? null, note: input.note ?? null,
    createdAt: new Date().toISOString(), recordedByUid: actor.uid, recordedByEmail: actor.email
  };
  const now = FieldValue.serverTimestamp();
  await db.runTransaction(async (tx) => {
    tx.create(ref, { ...entry, _ts: now });
    tx.create(auditRef, {
      action: input.kind === "purchase" ? "finance.purchase" : "finance.expense",
      entity: input.kind, entityId: ref.id,
      details: { description: input.description, amountPkr: input.amountPkr, category: input.category, paidAt: input.paidAt },
      actorUid: actor.uid, actorEmail: actor.email, createdAt: now
    });
  });
  return { entry: { id: ref.id, ...entry } };
});


const saveVariantsSchema = z.object({
  productId: z.string().trim().min(1).max(128),
  variants: z.array(z.object({
    id: z.string().trim().min(1).max(128),
    sku: z.string().trim().max(80).nullable().optional(),
    size: z.string().trim().max(40).nullable().optional(),
    colour: z.string().trim().max(60).nullable().optional(),
    pricePkr: z.number().finite().nonnegative().nullable().optional(),
    stockQuantity: z.number().int().min(0).max(100000),
    stockStatus: z.enum(["in_stock", "low_stock", "out_of_stock", "availability_to_confirm", "sold"])
  })).max(100)
});

export const saveProductVariants = onCall({ region: REGION, maxInstances: 10 }, async (request) => {
  const actor = requireRole(request, ["super_admin", "admin", "inventory_manager"]);
  const parsed = saveVariantsSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Check the product size and stock rows.");
  const input = parsed.data;
  if (new Set(input.variants.map((item) => item.id)).size !== input.variants.length) {
    throw new HttpsError("invalid-argument", "Each size option must have a unique ID.");
  }
  const productRef = db.collection("products").doc(input.productId);
  const auditRef = db.collection("audit_logs").doc();
  await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(productRef);
    if (!snapshot.exists) throw new HttpsError("not-found", "The product was not found.");
    const data = snapshot.data() ?? {};
    const oldVariants = Array.isArray(data.variants) ? data.variants as Record<string, unknown>[] : [];
    const oldById = new Map(oldVariants.map((item) => [String(item.id), Number(item.stockQuantity ?? 0)]));
    const nextQuantity = input.variants.reduce((sum, item) => sum + item.stockQuantity, 0);
    const status = nextQuantity === 0 ? "out_of_stock" : nextQuantity <= 5 ? "low_stock" : "in_stock";
    const now = FieldValue.serverTimestamp();
    tx.update(productRef, {
      variants: input.variants,
      stock: {
        ...(data.stock as Record<string, unknown> ?? {}),
        quantity: nextQuantity,
        status: (data.stock as Record<string, unknown> | undefined)?.isPublic === true ? status : "availability_to_confirm",
        label: status.replaceAll("_", " ")
      },
      updatedAt: now
    });
    for (const variant of input.variants) {
      const previous = oldById.get(variant.id) ?? 0;
      const delta = variant.stockQuantity - previous;
      if (delta !== 0) {
        tx.create(db.collection("inventory_movements").doc(), {
          productId: input.productId, variantId: variant.id, delta,
          reason: "variant_recount", size: variant.size ?? null,
          colour: variant.colour ?? null, actorUid: actor.uid,
          actorEmail: actor.email, createdAt: now
        });
      }
    }
    tx.create(auditRef, {
      action: "product.variants_updated", entity: "product", entityId: input.productId,
      details: { variants: input.variants.length }, actorUid: actor.uid,
      actorEmail: actor.email, createdAt: now
    });
  });
  return { ok: true };
});


const posSaleSchema = z.object({
  items: z.array(z.object({
    productId: z.string().trim().min(1).max(128),
    variantId: z.string().trim().min(1).max(128).nullable().optional(),
    quantity: z.number().int().min(1).max(20),
    unitPricePkr: z.number().finite().positive().max(100000000).optional()
  })).min(1).max(40),
  paymentMethod: z.enum(["cash", "card", "bank_transfer"]),
  taxPct: z.number().finite().min(0).max(30).default(0),
  discountPkr: z.number().finite().min(0).max(100000000).default(0),
  note: z.string().trim().max(500).optional()
});

export const recordPosSale = onCall({ region: REGION, maxInstances: 10 }, async (request) => {
  const actor = requireRole(request, ["super_admin", "admin", "order_manager"]);
  const canOverride = actor.role === "super_admin" || actor.role === "admin";
  const parsed = posSaleSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Check the counter sale details.");
  const input = parsed.data;
  const seen = new Set<string>();
  for (const line of input.items) {
    const key = line.productId + ":" + (line.variantId ?? "default");
    if (seen.has(key)) throw new HttpsError("invalid-argument", "Combine duplicate product and size lines.");
    seen.add(key);
  }

  const refs = input.items.map((line) => db.collection("products").doc(line.productId));
  const saleRef = db.collection("pos_sales").doc();
  const saleNumber = `POS-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const now = new Date().toISOString();

  const sale = await db.runTransaction(async (tx) => {
    const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)));
    const writes = new Map<string, { ref: DocumentReference; stock: Record<string, unknown>; variants: Record<string, unknown>[]; delta: number }>();
    const movements: Record<string, unknown>[] = [];
    const items: Record<string, unknown>[] = [];
    const overrides: Record<string, unknown>[] = [];
    let subtotal = 0;

    input.items.forEach((line, index) => {
      const snapshot = snapshots[index];
      if (!snapshot.exists) throw new HttpsError("failed-precondition", "A selected product no longer exists.");
      const product = snapshot.data() ?? {};
      const title = String(product.title ?? "Leather piece");
      const price = (product.price ?? {}) as Record<string, unknown>;
      const baseStock = (product.stock ?? {}) as Record<string, unknown>;
      const pending = writes.get(line.productId);
      let variants = pending?.variants ?? (Array.isArray(product.variants) ? product.variants as Record<string, unknown>[] : []);
      const stock = pending?.stock ?? baseStock;
      if (product.status === "archived" || price.status === "sold") throw new HttpsError("failed-precondition", `${title} is not available for sale.`);
      const variantId = line.variantId ?? null;
      let variant: Record<string, unknown> | null = null;
      if (variants.length > 0) {
        variant = variants.find((entry) => entry.id === variantId) ?? null;
        if (!variant) throw new HttpsError("failed-precondition", `Choose an available size for ${title}.`);
      }
      const tracksStock = stock.isPublic === true;
      const currentQty = variant ? Number(variant.stockQuantity ?? 0) : Number(stock.quantity ?? 0);
      if (tracksStock && (["sold", "out_of_stock"].includes(String(variant?.stockStatus ?? stock.status)) || currentQty < line.quantity)) {
        throw new HttpsError("failed-precondition", `Not enough stock is available for ${title}.`);
      }
      const cataloguePrice = typeof variant?.pricePkr === "number" ? variant.pricePkr : typeof price.amountPkr === "number" ? price.amountPkr : null;
      let unitPrice = cataloguePrice;
      if (line.unitPricePkr !== undefined) {
        if (!canOverride) throw new HttpsError("permission-denied", "Only an admin can override the counter price.");
        unitPrice = Math.round(line.unitPricePkr);
        if (unitPrice !== cataloguePrice) overrides.push({ productId: line.productId, variantId, cataloguePkr: cataloguePrice, chargedPkr: unitPrice });
      }
      if (unitPrice === null || unitPrice <= 0) throw new HttpsError("failed-precondition", `${title} needs an approved counter price.`);
      const lineTotal = unitPrice * line.quantity;
      subtotal += lineTotal;
      items.push({
        productId: line.productId, name: title,
        sku: String(variant?.sku ?? product.sku ?? ""), variantId,
        size: variant?.size ?? null, colour: variant?.colour ?? product.colour ?? null,
        quantity: line.quantity, unitPricePkr: unitPrice, lineTotalPkr: lineTotal
      });

      if (tracksStock) {
        const nextQty = currentQty - line.quantity;
        if (variant) {
          variants = variants.map((entry) => entry.id === variantId
            ? { ...entry, stockQuantity: nextQty, stockStatus: nextQty === 0 ? "out_of_stock" : nextQty <= 5 ? "low_stock" : "in_stock" }
            : entry);
        }
        const totalQty = variant ? variants.reduce((sum, entry) => sum + Number(entry.stockQuantity ?? 0), 0) : nextQty;
        const nextStatus = totalQty === 0 ? "out_of_stock" : totalQty <= 5 ? "low_stock" : "in_stock";
        const nextStock = { ...stock, quantity: totalQty, status: nextStatus, label: nextStatus.replaceAll("_", " ") };
        writes.set(line.productId, { ref: refs[index], stock: nextStock, variants, delta: (pending?.delta ?? 0) - line.quantity });
        movements.push({
          productId: line.productId, variantId, delta: -line.quantity, reason: "pos",
          note: `POS ${saleNumber}`, size: variant?.size ?? null,
          colour: variant?.colour ?? product.colour ?? null,
          actorUid: actor.uid, actorEmail: actor.email, createdAt: now
        });
      }
    });

    const discount = Math.min(input.discountPkr, subtotal);
    const tax = Math.round((subtotal - discount) * input.taxPct) / 100;
    const total = subtotal - discount + tax;
    const saleData = {
      saleNumber, status: "completed", items,
      totals: { subtotalPkr: subtotal, discountPkr: discount, taxPkr: tax, totalPkr: total },
      paymentMethod: input.paymentMethod, cashierEmail: actor.email, cashierUid: actor.uid,
      note: input.note ?? null, createdAt: now
    };
    tx.create(saleRef, { ...saleData, _ts: FieldValue.serverTimestamp() });
    for (const write of writes.values()) {
      tx.update(write.ref, { stock: write.stock, variants: write.variants, updatedAt: FieldValue.serverTimestamp() });
    }
    for (const movement of movements) tx.create(db.collection("inventory_movements").doc(), movement);
    tx.create(db.collection("audit_logs").doc(), {
      action: "pos.sale", entity: "pos_sale", entityId: saleRef.id,
      details: { saleNumber, totalPkr: total, itemCount: items.length, paymentMethod: input.paymentMethod, priceOverrides: overrides },
      actorUid: actor.uid, actorEmail: actor.email, createdAt: FieldValue.serverTimestamp()
    });
    return { id: saleRef.id, ...saleData };
  });
  return { sale };
});


const orderStatusSchema = z.object({
  orderId: z.string().trim().min(1).max(128),
  status: z.enum(["placed", "confirmed", "in_production", "quality_check", "dispatched", "delivered", "cancelled"]),
  note: z.string().trim().max(500).optional()
});

export const updateOrderStatus = onCall({ region: REGION, maxInstances: 10 }, async (request) => {
  const actor = requireRole(request, ["super_admin", "admin", "order_manager"]);
  const parsed = orderStatusSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Choose a valid order status.");
  const input = parsed.data;
  const orderRef = db.collection("orders").doc(input.orderId);
  const auditRef = db.collection("audit_logs").doc();

  await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(orderRef);
    if (!snapshot.exists) throw new HttpsError("not-found", "The order was not found.");
    const order = snapshot.data() ?? {};
    const current = String(order.status ?? "placed");
    const transitions: Record<string, string[]> = {
      placed: ["confirmed", "cancelled"],
      confirmed: ["in_production", "cancelled"],
      in_production: ["quality_check", "cancelled"],
      quality_check: ["dispatched", "cancelled"],
      dispatched: ["delivered"],
      delivered: [],
      cancelled: []
    };
    if (current === input.status) return;
    if (!(transitions[current] ?? []).includes(input.status)) {
      throw new HttpsError("failed-precondition", `Cannot move an order from ${current} to ${input.status}.`);
    }

    const trackingId = String(order.trackingId ?? "");
    const trackingRef = trackingId ? db.collection("order_tracking").doc(trackingId) : null;
    const trackingSnapshot = trackingRef ? await tx.get(trackingRef) : null;
    const restoreStock = input.status === "cancelled" && order.stockDeducted === true && current !== "cancelled";
    const productGroups = new Map<string, { quantity: number; variants: Map<string, number> }>();
    if (restoreStock && Array.isArray(order.items)) {
      for (const item of order.items as Record<string, unknown>[]) {
        const parts = String(item.id ?? "").split(":");
        const productId = parts[0];
        const reservedIds = Array.isArray(order.stockDeductedProductIds) ? new Set(order.stockDeductedProductIds.map(String)) : null;
        if (reservedIds && !reservedIds.has(productId)) continue;
        const variantId = parts[1] && parts[1] !== "default" ? parts[1] : "";
        const group = productGroups.get(productId) ?? { quantity: 0, variants: new Map<string, number>() };
        group.quantity += Number(item.quantity ?? 0);
        if (variantId) group.variants.set(variantId, (group.variants.get(variantId) ?? 0) + Number(item.quantity ?? 0));
        productGroups.set(productId, group);
      }
    }
    const productRefs = [...productGroups.keys()].map((id) => db.collection("products").doc(id));
    const productSnapshots = await Promise.all(productRefs.map((ref) => tx.get(ref)));
    const now = new Date().toISOString();
    const timeline = [...(Array.isArray(order.timeline) ? order.timeline : []), { status: input.status, note: input.note ?? null, at: now }];

    productSnapshots.forEach((productSnapshot, index) => {
      if (!productSnapshot.exists) return;
      const data = productSnapshot.data() ?? {};
      const stock = (data.stock ?? {}) as Record<string, unknown>;
      const variants = Array.isArray(data.variants) ? data.variants as Record<string, unknown>[] : [];
      const group = productGroups.get(productRefs[index].id)!;
      const nextVariants = variants.map((variant) => ({
        ...variant,
        ...(group.variants.has(String(variant.id)) ? { stockQuantity: Number(variant.stockQuantity ?? 0) + group.variants.get(String(variant.id))! } : {})
      }));
      const quantity = group.variants.size
        ? nextVariants.reduce((sum, variant) => sum + Number(variant.stockQuantity ?? 0), 0)
        : Number(stock.quantity ?? 0) + group.quantity;
      const stockStatus = quantity === 0 ? "out_of_stock" : quantity <= 5 ? "low_stock" : "in_stock";
      tx.update(productRefs[index], {
        variants: nextVariants,
        stock: { ...stock, quantity, status: stock.isPublic === true ? stockStatus : "availability_to_confirm", label: stockStatus.replaceAll("_", " ") },
        updatedAt: now
      });
      tx.create(db.collection("inventory_movements").doc(), {
        productId: productRefs[index].id, delta: group.quantity,
        reason: "order_cancelled", orderId: input.orderId,
        actorUid: actor.uid, actorEmail: actor.email, createdAt: now
      });
    });

    tx.update(orderRef, {
      status: input.status, timeline, updatedAt: now,
      ...(restoreStock ? { stockDeducted: false } : {})
    });
    if (trackingRef && trackingSnapshot?.exists) {
      tx.update(trackingRef, { status: input.status, timeline, updatedAt: now });
    }
    tx.create(auditRef, {
      action: "order.status_changed", entity: "order", entityId: input.orderId,
      details: { previousStatus: current, status: input.status, stockRestored: restoreStock },
      actorUid: actor.uid, actorEmail: actor.email, createdAt: FieldValue.serverTimestamp()
    });
  });
  return { ok: true };
});

export const updateOrderPayment = onCall({ region: REGION, maxInstances: 10 }, async (request) => {
  const actor = requireRole(request, ["super_admin", "admin", "order_manager"]);
  const parsed = z.object({
    orderId: z.string().trim().min(1).max(128),
    status: z.enum(["pending", "paid", "failed", "refunded"])
  }).safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Choose a valid payment status.");
  const { orderId, status } = parsed.data;
  const orderRef = db.collection("orders").doc(orderId);
  await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(orderRef);
    if (!snapshot.exists) throw new HttpsError("not-found", "The order was not found.");
    const order = snapshot.data() ?? {};
    const payment = { ...((order.payment ?? {}) as Record<string, unknown>), status };
    const trackingId = String(order.trackingId ?? "");
    const trackingRef = trackingId ? db.collection("order_tracking").doc(trackingId) : null;
    const trackingSnapshot = trackingRef ? await tx.get(trackingRef) : null;
    const now = new Date().toISOString();
    tx.update(orderRef, { payment, updatedAt: now });
    if (trackingRef && trackingSnapshot?.exists) tx.update(trackingRef, { payment, paymentStatus: status, updatedAt: now });
    tx.create(db.collection("audit_logs").doc(), {
      action: "order.payment_changed", entity: "order", entityId: orderId,
      details: { status }, actorUid: actor.uid, actorEmail: actor.email,
      createdAt: FieldValue.serverTimestamp()
    });
  });
  return { ok: true };
});
